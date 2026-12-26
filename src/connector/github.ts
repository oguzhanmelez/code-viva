import { execFile } from "node:child_process";
import { mkdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { say } from "../exam/language.ts";
import type { RepoSummary } from "../exam/types.ts";
import { VivaError } from "./errors.ts";
import { dataFolder } from "./settings.ts";

const run = promisify(execFile);
const MAX_REPO_KB = 300_000;
const CLONE_TIMEOUT_MS = 180_000;
const API_TIMEOUT_MS = 15_000;
const MAX_PULLS = 15;

export interface RepoLink {
  owner: string;
  name: string;
  /** What the link points at inside the repository, if anything. */
  pull?: number;
  commit?: string;
  branch?: string;
}

const OWNER = /^[a-z\d](?:[a-z\d-]{0,38})$/i;
const NAME = /^(?!\.{1,2}$)[\w.-]{1,100}$/;
const BRANCH = /^(?![-/.])(?!.*(?:\.\.|\/\/|@\{))[\w./+#@-]{1,200}$/;

/** Accepts what people paste from the address bar. Anything unusual is refused, not repaired. */
export function parseRepoLink(text: string): RepoLink | undefined {
  const match = text
    .trim()
    .match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)([^?#]*)(?:[?#].*)?$/i);
  if (!match) return undefined;
  const owner = match[1] ?? "";
  const name = (match[2] ?? "").replace(/\.git$/, "");
  if (!OWNER.test(owner) || !NAME.test(name)) return undefined;
  const [kind = "", ...rest] = (match[3] ?? "").split("/").filter(Boolean);
  const target = rest[0] ?? "";
  const link = { owner, name };
  if (kind === "pull" && /^\d{1,9}$/.test(target)) return { ...link, pull: Number(target) };
  if (kind === "commit" && /^[0-9a-f]{7,40}$/i.test(target)) return { ...link, commit: target };
  if (kind === "tree") {
    const branch = decodeURIComponent(rest.join("/"));
    if (BRANCH.test(branch)) return { ...link, branch };
  }
  return link;
}

const repoSchema = z.object({
  full_name: z.string(),
  description: z.string().nullable(),
  private: z.boolean(),
  size: z.number(),
  default_branch: z.string(),
});
const pullSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  updated_at: z.string(),
  merged_at: z.string().nullable(),
  state: z.string(),
  base: z.object({ ref: z.string(), sha: z.string() }),
  head: z.object({ sha: z.string() }),
});
export type Pull = z.infer<typeof pullSchema>;

/** The live site names its app, because GitHub allows an anonymous address only 60 requests an hour. */
function appIdentity(): Record<string, string> {
  const { GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) return {};
  return { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` };
}

async function api<T>(schema: z.ZodType<T>, path: string): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "code-viva",
      "X-GitHub-Api-Version": "2022-11-28",
      ...appIdentity(),
    },
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  }).catch((cause) => {
    throw new VivaError(
      say(
        "GitHub'a ulaşılamadı. İnternet bağlantını kontrol et.",
        "GitHub cannot be reached. Check your internet connection.",
      ),
      cause,
    );
  });
  if (response.status === 404) {
    throw new VivaError(
      say(
        "Bu depo bulunamadı. Herkese açık olduğundan emin ol.",
        "This repository was not found. Make sure it is public.",
      ),
    );
  }
  if (response.status === 403 || response.status === 429) {
    throw new VivaError(
      say(
        "GitHub bu saatlik istek sınırına ulaştı. Biraz sonra tekrar dene.",
        "The hourly GitHub request limit is reached. Try again a little later.",
      ),
    );
  }
  if (!response.ok)
    throw new VivaError(
      say(
        `GitHub beklenmeyen bir cevap verdi (${response.status}).`,
        `GitHub gave an unexpected answer (${response.status}).`,
      ),
    );
  return schema.parse(await response.json());
}

const ownRepoSchema = z.object({
  name: z.string(),
  private: z.boolean(),
  fork: z.boolean(),
  size: z.number(),
  language: z.string().nullable(),
  pushed_at: z.string().nullable(),
});

/**
 * Somebody's public repositories, the latest first. GitHub shows these to everybody,
 * so no permission is needed. What could not be opened anyway is left out.
 */
export async function listRepos(login: string, maxKb = MAX_REPO_KB): Promise<RepoSummary[]> {
  const repos = await api(
    z.array(ownRepoSchema),
    `/users/${encodeURIComponent(login)}/repos?type=owner&sort=pushed&per_page=100`,
  );
  return repos
    .filter((repo) => !repo.private && !repo.fork && repo.size > 0 && repo.size <= maxKb)
    .map(({ name, language, pushed_at }) => ({
      name,
      source: `https://github.com/${login}/${name}`,
      ...(language && { language }),
      ...(pushed_at && { pushedAt: pushed_at }),
    }))
    .filter(({ source }) => parseRepoLink(source));
}

export const listPulls = ({ owner, name }: RepoLink): Promise<Pull[]> =>
  api(
    z.array(pullSchema),
    `/repos/${owner}/${name}/pulls?state=all&sort=updated&direction=desc&per_page=${MAX_PULLS}`,
  );
export const readPull = ({ owner, name }: RepoLink, number: number): Promise<Pull> =>
  api(pullSchema, `/repos/${owner}/${name}/pulls/${number}`);

/** The names of the files a pull request touches. */
export const listPullFiles = async ({ owner, name }: RepoLink, number: number) =>
  (
    await api(
      z.array(z.object({ filename: z.string() })),
      `/repos/${owner}/${name}/pulls/${number}/files?per_page=60`,
    )
  ).map(({ filename }) => filename);

/** Nothing here may ask for a password, use a stored one or run code from the repository. */
const SAFE = ["-c", "core.hooksPath=/dev/null", "-c", "credential.helper="];
const git = (args: string[], cwd?: string) =>
  run("git", [...SAFE, ...args], {
    ...(cwd && { cwd }),
    timeout: CLONE_TIMEOUT_MS,
    maxBuffer: 1 << 26,
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", GIT_TERMINAL_PROMPT: "0" },
  });

export const repoFolder = ({ owner, name }: RepoLink) =>
  join(dataFolder(), "repos", owner.toLowerCase(), name.toLowerCase());

const syncing = new Map<string, Promise<unknown>>();

/** Brings a public repository to this computer, or up to date. */
export async function syncRepo(link: RepoLink, maxKb = MAX_REPO_KB): Promise<{ folder: string }> {
  const folder = repoFolder(link);
  // Two people may open the same repository at once; git cannot share one folder.
  const mine = (syncing.get(folder) ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => sync(link, folder, maxKb));
  syncing.set(folder, mine);
  try {
    return await mine;
  } finally {
    if (syncing.get(folder) === mine) syncing.delete(folder);
  }
}

async function sync(link: RepoLink, folder: string, maxKb: number): Promise<{ folder: string }> {
  const { owner, name } = link;
  const repo = await api(repoSchema, `/repos/${owner}/${name}`);
  if (repo.private)
    throw new VivaError(
      say(
        "Şimdilik yalnızca herkese açık depolar kullanılabilir.",
        "Only public repositories can be used for now.",
      ),
    );
  if (repo.size > maxKb) {
    throw new VivaError(
      say(
        `Bu depo çok büyük (${Math.round(repo.size / 1000)} MB).`,
        `This repository is too large (${Math.round(repo.size / 1000)} MB).`,
      ),
    );
  }
  const known = await stat(join(folder, ".git")).then(
    () => true,
    () => false,
  );
  try {
    if (!known) {
      await mkdir(dirname(folder), { recursive: true });
      const url = `https://github.com/${owner}/${name}.git`;
      await git(["clone", "-q", "--no-recurse-submodules", "--", url, folder]);
    } else {
      await git(["fetch", "-q", "--prune", "origin"], folder);
      await git(["checkout", "-q", "--detach", `origin/${repo.default_branch}`], folder);
    }
  } catch (cause) {
    // Half a copy would be taken for a complete one next time.
    if (!known) await rm(folder, { recursive: true, force: true });
    throw new VivaError(
      say(
        "Depo indirilemedi. Biraz sonra tekrar dene.",
        "The repository could not be downloaded. Try again a little later.",
      ),
      cause,
    );
  }
  return { folder };
}

/** Pull requests from forks are not part of a clone; GitHub keeps them under these names. */
export async function fetchPull(
  folder: string,
  pull: Pull,
): Promise<{ head: string; base: string }> {
  const ref = `refs/pull/${pull.number}/head`;
  await git(["fetch", "-q", "origin", `+${ref}:${ref}`], folder).catch((cause) => {
    throw new VivaError(
      say(`${pull.number} numaralı PR indirilemedi.`, `PR ${pull.number} could not be downloaded.`),
      cause,
    );
  });
  return { head: ref, base: pull.base.sha };
}
