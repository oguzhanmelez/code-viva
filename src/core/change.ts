import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isSecretFile, readProjectFile } from "./project.ts";

const run = promisify(execFile);

/** 1-based, inclusive. */
export interface LineRange {
  start: number;
  end: number;
}

/** What the exam is about: the lines somebody is about to ship. */
export interface Change {
  diff: string;
  files: { path: string; ranges: LineRange[] }[];
}

const TEST_FILE =
  /(^|\/)(tests?|__tests__|specs?)\/|(^|\/)(test|spec|conftest)\.\w+$|(^|\/)test_[^/]+$|[._-](test|spec)\.\w+$/i;

export const isTestFile = (path: string): boolean => TEST_FILE.test(path);

/** Everything that differs from `base`, including files git does not track yet. */
export async function readGitChange(root: string, base = "HEAD"): Promise<Change> {
  // A base that looks like an option would be parsed as one.
  if (base.startsWith("-")) throw new Error(`Invalid base revision: ${base}`);
  const git = async (...args: string[]) =>
    (await run("git", args, { cwd: root, maxBuffer: 1 << 26 })).stdout;
  const flags = ["--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "--relative"];
  const names = await git("diff", ...flags, "--name-only", "-z", "--diff-filter=AM", base, "--");
  const untracked = await git("ls-files", "-z", "--others", "--exclude-standard");

  const files: Change["files"] = [];
  const diffs: string[] = [];
  for (const path of names.split("\0").filter((name) => name && !isSecretFile(name))) {
    const compact = await git("diff", ...flags, "--unified=0", base, "--", path);
    const ranges = parseHunks(compact);
    if (ranges.length === 0) continue; // Binary or mode-only change.
    files.push({ path, ranges });
    diffs.push(await git("diff", ...flags, base, "--", path));
  }
  for (const path of untracked.split("\0").filter((name) => name && !isSecretFile(name))) {
    files.push(...(await wholeFiles(root, [path])).files);
  }
  return { diff: diffs.join(""), files };
}

/** Treats complete files as the change. Used for ready-made example projects. */
export async function wholeFiles(root: string, paths: string[]): Promise<Change> {
  const files = await Promise.all(
    paths.map(async (path) => {
      const lines = (await readProjectFile(root, path)).split("\n").length;
      return { path, ranges: [{ start: 1, end: lines }] };
    }),
  );
  return { diff: "", files };
}

export function parseHunks(diff: string): LineRange[] {
  return [...diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)].map((match) => {
    const start = Number(match[1]);
    const length = Number(match[2] ?? 1);
    // A pure deletion has no new lines; the lines around it are what changed.
    return length === 0 ? { start, end: start + 1 } : { start, end: start + length - 1 };
  });
}

/** True when the text to replace touches a changed line. */
export function isInsideChange(change: Change, path: string, source: string, find: string) {
  const at = source.indexOf(find);
  if (at === -1) return false;
  const start = source.slice(0, at).split("\n").length;
  const end = start + find.trimEnd().split("\n").length - 1;
  const ranges = change.files.find((file) => file.path === path)?.ranges ?? [];
  return ranges.some((range) => start <= range.end && end >= range.start);
}
