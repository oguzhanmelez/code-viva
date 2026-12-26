import { execFile } from "node:child_process";
import { access, realpath } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { type Change, isTestFile, readGitChange } from "../core/change.ts";
import { say } from "../exam/language.ts";
import { VivaError } from "./errors.ts";

const run = promisify(execFile);
export const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const MANIFESTS = ["viva.json", "package.json", "go.mod", "pyproject.toml", "requirements.txt"];
/** Documents, settings and assets: nothing here can be asked by running tests. */
const NOT_CODE =
  /\.(md|mdx|txt|rst|json|jsonc|ya?ml|toml|ini|cfg|lock|sum|mod|csv|html|css|scss|svg|png|jpe?g|gif|webp|ico|pdf|woff2?|snap)$|(^|\/)(\.[^/]+|LICENSE|Dockerfile|Makefile)$/i;

export const git = async (cwd: string, ...args: string[]) =>
  (await run("git", args, { cwd, maxBuffer: 1 << 26 })).stdout.trim();
export const tryGit = (cwd: string, ...args: string[]) => git(cwd, ...args).catch(() => undefined);

export const isExaminable = (path: string) => !isTestFile(path) && !NOT_CODE.test(path);

/** The nearest folder that can be tested on its own, without leaving the repository. */
export async function findProjectRoot(folder: string): Promise<string> {
  const start = await realpath(folder).catch(() => undefined);
  const top = start && (await tryGit(start, "rev-parse", "--show-toplevel"));
  if (!start || !top)
    throw new VivaError(
      say("Bu klasör bir git deposu değil.", "This folder is not a git repository."),
    );
  for (let current = start; ; current = dirname(current)) {
    for (const name of MANIFESTS) {
      if (
        await access(join(current, name)).then(
          () => true,
          () => false,
        )
      )
        return current;
    }
    if (current === top || relative(top, current).startsWith("..")) return top;
  }
}

/** Where the work that nobody else has seen yet begins. */
export async function findBase(root: string): Promise<string> {
  if (!(await tryGit(root, "rev-parse", "--verify", "HEAD"))) return EMPTY_TREE;
  for (const upstream of ["@{upstream}", "origin/HEAD", "origin/main", "origin/master"]) {
    const base = await tryGit(root, "merge-base", "HEAD", upstream);
    if (base) return base;
  }
  // Nothing was ever pushed: uncommitted work, or else the last commit.
  if (await tryGit(root, "status", "--porcelain")) return "HEAD";
  return (await tryGit(root, "rev-parse", "--verify", "HEAD~1")) ?? EMPTY_TREE;
}

export interface ChangeRequest {
  root: string;
  base?: string | undefined;
  /** Files or folders relative to the root. Empty: everything that changed. */
  paths?: string[] | undefined;
}

export async function readPendingChange({ root, base, paths = [] }: ChangeRequest) {
  const from = base ?? (await findBase(root));
  let change: Change;
  try {
    change = await readGitChange(root, from);
  } catch (cause) {
    throw new VivaError(
      say(
        `Değişiklik okunamadı. "${from}" geçerli bir git sürümü mü?`,
        `The change could not be read. Is "${from}" a valid git revision?`,
      ),
      cause,
    );
  }
  const wanted = paths.map((path) => path.replace(/^\.\//, "").replace(/\/$/, ""));
  const selected = (path: string) =>
    wanted.length === 0 || wanted.some((w) => w === "." || path === w || path.startsWith(`${w}/`));
  const files = change.files.filter(({ path }) => selected(path) && isExaminable(path));
  if (files.length === 0) {
    throw new VivaError(
      wanted.length
        ? say(
            "Seçtiğin dosyalarda sorulacak bir kod değişikliği yok.",
            "The files you chose have no code change to ask about.",
          )
        : base
          ? say(
              "Burada sorulacak bir kod değişikliği yok.",
              "There is no code change to ask about here.",
            )
          : say(
              "Gönderilmemiş bir kod değişikliği yok.",
              "There is no code change that has not been sent yet.",
            ),
    );
  }
  return { diff: wanted.length ? keepFiles(change.diff, selected) : change.diff, files };
}

const keepFiles = (diff: string, selected: (path: string) => boolean) =>
  diff
    .split(/^(?=diff --git )/m)
    .filter((part) => selected(part.match(/^\+\+\+ "?b\/(.+?)"?\t?$/m)?.[1] ?? ""))
    .join("");

/** Git's own ids for the current content of these files. */
export async function fileVersions(root: string, change: Change): Promise<string[]> {
  const ids = await tryGit(root, "hash-object", "--", ...change.files.map(({ path }) => path));
  return ids?.split("\n") ?? [];
}

/** Committed code files that would be pushed now and never were in an exam. */
export async function unexaminedFiles(folder: string, examined: string[]): Promise<string[]> {
  const root = await tryGit(folder, "rev-parse", "--show-toplevel");
  if (!root) return [];
  const found = await findBase(root);
  const base =
    found === "HEAD" ? ((await tryGit(root, "rev-parse", "HEAD~1")) ?? EMPTY_TREE) : found;
  const flags = ["--raw", "-z", "--no-abbrev", "--no-renames", "--diff-filter=AM"];
  const raw = (await tryGit(root, "diff", ...flags, base, "HEAD")) ?? "";
  // Pairs of ":<modes> <old id> <new id> <status>" and the path.
  const parts = raw.split("\0");
  const files: string[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const id = parts[i]?.split(" ")[3] ?? "";
    const path = parts[i + 1] ?? "";
    if (isExaminable(path) && !examined.includes(id)) files.push(path);
  }
  return files;
}
