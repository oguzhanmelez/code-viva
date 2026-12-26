import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  fileVersions,
  findProjectRoot,
  readPendingChange,
  unexaminedFiles,
} from "../../src/connector/pending-change.ts";

let base: string;
let root: string;
const gitIn = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    cwd,
    stdio: "pipe",
  });
const git = (...args: string[]) => gitIn(root, ...args);
const write = (file: string, text: string) => writeFile(join(root, file), text);
const commit = (message: string) => {
  git("add", ".");
  git("commit", "-qm", message);
};
const changed = async (request: { base?: string; paths?: string[] } = {}) =>
  (await readPendingChange({ root, ...request })).files.map(({ path }) => path);

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "code-viva-pending-")));
  root = join(base, "project");
  await mkdir(root);
  git("init", "-q", "-b", "main");
  await write("package.json", "{}");
  await write("a.js", "1\n");
  await write("b.js", "1\n");
});
afterEach(() => rm(base, { recursive: true, force: true }));

/** Everything committed so far counts as pushed. */
const push = () => {
  gitIn(base, "init", "-q", "--bare", "remote.git");
  git("remote", "add", "origin", join(base, "remote.git"));
  git("push", "-qu", "origin", "main");
};

test("asks about all code in a repository without commits", async () => {
  await write("a.test.js", "");
  await write("README.md", "");
  expect(await changed()).toEqual(["a.js", "b.js"]);
});

test("falls back to uncommitted work, then to the last commit, when nothing was pushed", async () => {
  commit("one");
  await write("a.js", "2\n");
  expect(await changed()).toEqual(["a.js"]);
  commit("two");
  expect(await changed()).toEqual(["a.js"]);
});

test("covers every commit since the last push, plus uncommitted work", async () => {
  commit("one");
  push();
  await expect(changed()).rejects.toThrow("Gönderilmemiş bir kod değişikliği yok");
  await write("a.js", "2\n");
  commit("two");
  await write("b.js", "2\n");
  expect(await changed()).toEqual(["a.js", "b.js"]);
});

test("can be limited to some files, also inside the diff", async () => {
  commit("one");
  await write("a.js", "2\n");
  await write("b.js", "2\n");
  const { files, diff } = await readPendingChange({ root, paths: ["./b.js"] });
  expect(files.map(({ path }) => path)).toEqual(["b.js"]);
  expect(diff).toContain("b/b.js");
  expect(diff).not.toContain("a.js");
  await expect(changed({ base: "nope" })).rejects.toThrow("nope");
});

test("finds the nearest package inside a repository, and never leaves it", async () => {
  await mkdir(join(root, "packages/cart/src"), { recursive: true });
  await write("packages/cart/package.json", "{}");
  expect(await findProjectRoot(join(root, "packages/cart/src"))).toBe(join(root, "packages/cart"));
  expect(await findProjectRoot(join(root, "packages"))).toBe(root);
  await expect(findProjectRoot(base)).rejects.toThrow("git deposu değil");
});

test("reminds only about pushed code that was never in an exam", async () => {
  commit("one");
  push();
  await write("a.js", "2\n");
  await write("notes.md", "x");
  const examined = await fileVersions(root, await readPendingChange({ root }));
  commit("two");
  expect(await unexaminedFiles(root, [])).toEqual(["a.js"]);
  expect(await unexaminedFiles(root, examined)).toEqual([]);
  await write("a.js", "3\n");
  commit("three");
  expect(await unexaminedFiles(root, examined)).toEqual(["a.js"]);
  expect(await unexaminedFiles(base, [])).toEqual([]);
});
