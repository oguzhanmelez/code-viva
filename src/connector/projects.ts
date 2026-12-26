import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { basename, isAbsolute, join, relative } from "node:path";
import { say } from "../exam/language.ts";
import type { ProjectView, ScopeChoice } from "../exam/types.ts";
import { VivaError } from "./errors.ts";
import {
  fetchPull,
  listPullFiles,
  listPulls,
  parseRepoLink,
  type RepoLink,
  readPull,
  syncRepo,
} from "./github.ts";
import { findProjectRoot, git, readPendingChange, tryGit } from "./pending-change.ts";
import { listCommits, listFiles, listParts, type Scope } from "./scope.ts";
import type { SavedProject } from "./settings.ts";

const idOf = (source: string) => createHash("sha256").update(source).digest("hex").slice(0, 16);

/** Where the list of projects is kept. */
export interface ProjectStore {
  all: () => Promise<Record<string, SavedProject>>;
  save: (id: string, project: SavedProject) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** On the live site a path would name a folder of the server. */
  allowFolders: boolean;
  maxRepoKb?: number;
}

/** The projects a developer connected: a GitHub repository or a folder on this computer. */
export function createProjects(store: ProjectStore) {
  const find = async (id: string) => {
    const project = (await store.all())[id];
    if (!project) throw new VivaError(say("Bu proje bulunamadı.", "This project was not found."));
    const link = linkOf(project);
    // A server that restarted lost its copies, but not the list.
    if (link && !existsSync(project.folder)) await syncRepo(link, store.maxRepoKb);
    return project;
  };
  const linkOf = ({ source }: SavedProject): RepoLink | undefined => parseRepoLink(source);

  async function overview(id: string, project: SavedProject): Promise<ProjectView> {
    const link = linkOf(project);
    const [commits, parts, files, pulls, pending] = await Promise.all([
      listCommits(project.folder),
      listParts(project.folder),
      listFiles(project.folder),
      // The rest of the page is still useful when GitHub's list cannot be read.
      link ? listPulls(link).catch(() => []) : [],
      link
        ? []
        : findProjectRoot(project.folder)
            .then(async (root) => {
              const change = await readPendingChange({ root });
              return change.files.map(({ path }) => join(relative(project.folder, root), path));
            })
            .catch(() => []),
    ]);
    return {
      id,
      name: project.name,
      source: project.source,
      kind: link ? "github" : "folder",
      pending,
      commits,
      parts,
      files,
      pulls: pulls.map(({ number, title, updated_at, merged_at, state }) => ({
        number,
        title,
        date: updated_at,
        state: merged_at ? "merged" : state === "open" ? "open" : "closed",
      })),
    };
  }

  return {
    list: async () =>
      Object.entries(await store.all())
        .map(([id, { name, source, usedAt }]) => ({ id, name, source, usedAt }))
        .sort((a, b) => b.usedAt.localeCompare(a.usedAt)),

    /** Takes what the developer pasted: a GitHub address or the path of a folder. */
    async connect(source: string): Promise<{ project: ProjectView; suggested?: ScopeChoice }> {
      const text = source.trim();
      const link = parseRepoLink(text);
      let project: SavedProject;
      let suggested: ScopeChoice | undefined;
      if (link) {
        const { folder } = await syncRepo(link, store.maxRepoKb);
        const address = `https://github.com/${link.owner}/${link.name}`;
        project = { name: link.name, source: address, folder, usedAt: new Date().toISOString() };
        if (link.pull) suggested = { kind: "pull", number: link.pull };
        else if (link.commit) suggested = { kind: "commit", commit: link.commit };
        else if (link.branch) suggested = { kind: "branch", branch: link.branch };
      } else {
        if (!store.allowFolders) {
          throw new VivaError(
            say(
              "Herkese açık bir GitHub linki yapıştır, örneğin github.com/sen/projen.",
              "Paste a link to a public GitHub repository, for example github.com/you/project.",
            ),
          );
        }
        if (!isAbsolute(text)) {
          throw new VivaError(
            say(
              "Bir GitHub linki ya da klasörün tam yolunu yapıştır, örneğin /Users/sen/projem.",
              "Paste a GitHub link or the full path of a folder, for example /Users/you/project.",
            ),
          );
        }
        const folder = await realpath(text).catch(() => undefined);
        const top = folder && (await tryGit(folder, "rev-parse", "--show-toplevel"));
        if (!top)
          throw new VivaError(
            say(
              "Bu klasör bulunamadı ya da bir git deposu değil.",
              "This folder was not found or is not a git repository.",
            ),
          );
        project = {
          name: basename(top),
          source: top,
          folder: top,
          usedAt: new Date().toISOString(),
        };
      }
      const id = idOf(project.source.toLowerCase());
      await store.save(id, project);
      const view = await overview(id, project);
      return { project: view, ...(suggested && { suggested }) };
    },

    /**
     * Only takes it off the list. The code is not touched, and the exams stay: they belong to the
     * same id, so they are back when the project is connected again.
     */
    remove: (id: string) => store.remove(id),

    /** Reads the project again, so that new commits show up. */
    async view(id: string): Promise<ProjectView> {
      return overview(id, await find(id));
    },

    /** Only what is needed to draw the project; does not ask GitHub. */
    files: async (id: string) => listFiles((await find(id)).folder),

    async pullFiles(id: string, number: number): Promise<string[]> {
      const link = linkOf(await find(id));
      return link ? listPullFiles(link, number) : [];
    },

    /** Turns the developer's choice into code that can be examined. */
    async scope(id: string, choice: ScopeChoice) {
      const project = await find(id);
      const { folder } = project;
      const link = linkOf(project);
      await store.save(id, { ...project, usedAt: new Date().toISOString() });
      const result = (scope: Scope, label: string) => ({ project, scope, label, isPublic: !!link });
      switch (choice.kind) {
        case "pending":
          return result(
            { kind: "pending" },
            say("Gönderilmemiş değişiklikler", "Changes not sent yet"),
          );
        case "commit": {
          const commit = choice.commit;
          const title = await tryGit(
            folder,
            "log",
            "-1",
            "--format=%s",
            `${commit}^{commit}`,
            "--",
          );
          return result({ kind: "commit", commit }, title || commit.slice(0, 7));
        }
        case "branch": {
          const head = link ? `origin/${choice.branch}` : choice.branch;
          const base = await mainLine(folder);
          return result({ kind: "branch", head, base }, choice.branch);
        }
        case "pull": {
          if (!link)
            throw new VivaError(
              say(
                "PR yalnızca GitHub projelerinde seçilebilir.",
                "A PR can only be chosen for GitHub projects.",
              ),
            );
          const pull = await readPull(link, choice.number);
          const range = await fetchPull(folder, pull);
          return result({ kind: "branch", ...range }, `PR ${pull.number}: ${pull.title}`);
        }
        case "part":
          return result(
            { kind: "part", paths: choice.paths },
            choice.paths[0] === "."
              ? say("Projenin tamamı", "The whole project")
              : choice.paths.join(", "),
          );
      }
    },
  };
}

async function mainLine(folder: string): Promise<string> {
  for (const name of ["origin/HEAD", "origin/main", "origin/master", "main", "master"]) {
    if (await tryGit(folder, "rev-parse", "--verify", `${name}^{commit}`)) return name;
  }
  return git(folder, "rev-parse", "HEAD");
}
