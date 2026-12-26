import { execFile } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { type Change, wholeFiles } from "../core/change.ts";
import { listProjectFiles } from "../core/project.ts";
import { say } from "../exam/language.ts";
import type { ProjectFile } from "../exam/types.ts";
import { VivaError } from "./errors.ts";
import {
  EMPTY_TREE,
  findProjectRoot,
  git,
  isExaminable,
  readPendingChange,
  tryGit,
} from "./pending-change.ts";

const run = promisify(execFile);
/** More than this cannot be understood, or asked about, in one sitting. */
const MAX_PART_FILES = 25;
/** Enough to draw; a page does not need the names of thousands of files. */
const MAX_NAMES = 60;
const MAX_DRAWN_FILES = 400;

/** What an exam is about. */
export type Scope =
  /** Work nobody else has seen yet. */
  | { kind: "pending"; base?: string | undefined; paths?: string[] | undefined }
  /** One commit: what it changed, in the code as it was then. */
  | { kind: "commit"; commit: string }
  /** A pull request or branch: everything since it left the main line. */
  | { kind: "branch"; head: string; base: string }
  /** Existing code, whoever wrote it and whenever. */
  | { kind: "part"; paths: string[] };

export interface Subject {
  /** The folder that is examined. Temporary when the scope is an older state of the code. */
  root: string;
  change: Change;
  dispose: () => Promise<void>;
}

const keep = async () => undefined;

/** Finds the code a scope means. `folder` is any folder of a git repository. */
export async function resolveScope(folder: string, scope: Scope): Promise<Subject> {
  if (scope.kind === "pending") {
    const root = await findProjectRoot(folder);
    const { base, paths } = scope;
    return { root, change: await readPendingChange({ root, base, paths }), dispose: keep };
  }
  if (scope.kind === "part") return { ...(await readPart(folder, scope.paths)), dispose: keep };

  const head = await revision(folder, scope.kind === "commit" ? scope.commit : scope.head);
  const base =
    scope.kind === "commit"
      ? ((await tryGit(folder, "rev-parse", "--verify", `${head}^1`)) ?? EMPTY_TREE)
      : await git(folder, "merge-base", await revision(folder, scope.base), head).catch((cause) => {
          throw new VivaError(
            say(
              "Bu dal ile ana dalın ortak bir başlangıcı yok.",
              "This branch and the main branch have no common start.",
            ),
            cause,
          );
        });
  const checkout = await mkdtemp(join(tmpdir(), "code-viva-checkout-"));
  const dispose = () => rm(checkout, { recursive: true, force: true });
  try {
    // A separate copy: the developer's own folder stays exactly as it is.
    const top = await git(folder, "rev-parse", "--show-toplevel");
    const quiet = ["-c", "core.hooksPath=/dev/null", "-c", "advice.detachedHead=false"];
    await run("git", [...quiet, "clone", "-q", "--shared", "--no-checkout", top, checkout]);
    await run("git", [...quiet, "checkout", "-q", "--detach", head], { cwd: checkout });
    const names = await git(checkout, "diff", "--name-only", "--no-renames", "-z", base, "HEAD");
    const changed = names.split("\0").filter((name) => name && isExaminable(name));
    const root = await findProjectRoot(join(checkout, commonFolder(changed)));
    return { root, change: await readPendingChange({ root, base }), dispose };
  } catch (cause) {
    await dispose();
    throw cause;
  }
}

async function revision(folder: string, name: string): Promise<string> {
  const id = name.startsWith("-")
    ? undefined
    : await tryGit(folder, "rev-parse", "--verify", `${name}^{commit}`);
  if (!id)
    throw new VivaError(
      say(`"${name}" bu projede bulunamadı.`, `"${name}" was not found in this project.`),
    );
  return id;
}

async function readPart(folder: string, paths: string[]) {
  const top = await git(folder, "rev-parse", "--show-toplevel").catch((cause) => {
    throw new VivaError(
      say("Bu klasör bir git deposu değil.", "This folder is not a git repository."),
      cause,
    );
  });
  const inside = (file: string) =>
    paths.some((path) => path === "." || file === path || file.startsWith(`${path}/`));
  const files = (await listProjectFiles(top)).filter((file) => inside(file) && isExaminable(file));
  if (files.length === 0)
    throw new VivaError(
      say("Seçtiğin bölümde sorulacak kod yok.", "The part you chose has no code to ask about."),
    );
  if (files.length > MAX_PART_FILES) {
    throw new VivaError(
      say(
        `Seçtiğin bölümde ${files.length} dosya var. Daha küçük bir bölüm seç (en fazla ${MAX_PART_FILES}).`,
        `The part you chose has ${files.length} files. Choose a smaller one (at most ${MAX_PART_FILES}).`,
      ),
    );
  }
  const root = await findProjectRoot(join(top, commonFolder(files)));
  const from = relative(top, root);
  const own = files.map((file) => (from ? relative(from, file) : file));
  return { root, change: await wholeFiles(root, own) };
}

/** The deepest folder that holds all of these files. */
export function commonFolder(files: string[]): string {
  const [first = "", ...rest] = files.map((file) => dirname(file).split("/"));
  if (!first) return ".";
  const shared = first.findIndex((name, at) => rest.some((parts) => parts[at] !== name));
  return (shared === -1 ? first : first.slice(0, shared)).join("/") || ".";
}

export interface CommitInfo {
  id: string;
  title: string;
  date: string;
  /** Code files it touched, and the names of the first ones. */
  files: number;
  paths: string[];
}

/** The latest commits that changed code; merges only repeat what others brought in. */
export async function listCommits(folder: string, limit = 20): Promise<CommitInfo[]> {
  if (!(await tryGit(folder, "rev-parse", "--verify", "HEAD"))) return [];
  const format = "--format=%x00%x00%H%x00%cI%x00%s%x00";
  const log = await git(folder, "log", "--no-merges", "-n", "80", "--name-only", "-z", format);
  return log
    .split(/\0\0(?=[0-9a-f]{40}\0)/)
    .flatMap((entry) => {
      const [id, date, title, ...names] = entry.replace(/^\0+/, "").split("\0");
      const files = names.map((name) => name.trim()).filter((name) => name && isExaminable(name));
      return id && date && files.length > 0
        ? [{ id, date, title: title ?? "", files: files.length, paths: files.slice(0, MAX_NAMES) }]
        : [];
    })
    .slice(0, limit);
}

/** The code files with their sizes, largest first. */
export async function listFiles(folder: string): Promise<ProjectFile[]> {
  const top = await git(folder, "rev-parse", "--show-toplevel");
  const code = (await listProjectFiles(top)).filter(isExaminable);
  const files = await Promise.all(
    code.map(async (path) => ({
      path,
      size: await stat(join(top, path)).then(
        ({ size }) => size,
        () => 0,
      ),
    })),
  );
  return files.sort((a, b) => b.size - a.size).slice(0, MAX_DRAWN_FILES);
}

export interface Part {
  path: string;
  files: number;
  /** The files of such a folder are listed one by one after it. */
  tooBig: boolean;
}

/** Folders with code directly inside, so that each one is a topic of its own. */
export async function listParts(folder: string): Promise<Part[]> {
  const top = await git(folder, "rev-parse", "--show-toplevel");
  const code = (await listProjectFiles(top)).filter(isExaminable);
  const folders = new Set(code.map((file) => dirname(file)));
  const parts = [...folders].flatMap((path) => {
    const files = code.filter((file) => path === "." || file.startsWith(`${path}/`)).length;
    const tooBig = files > MAX_PART_FILES;
    const own = tooBig ? code.filter((file) => dirname(file) === path) : [];
    return [
      { path, files, tooBig },
      ...own.map((file) => ({ path: file, files: 1, tooBig: false })),
    ];
  });
  return parts.sort((a, b) => a.path.localeCompare(b.path)).slice(0, 200);
}
