import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { parseRepoLink } from "../../src/connector/github.ts";
import { commonFolder, listCommits, listParts, resolveScope } from "../../src/connector/scope.ts";
import { readProjectFile } from "../../src/core/project.ts";

let root: string;
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    cwd: root,
    encoding: "utf8",
  }).trim();
const commit = async (message: string, files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) {
    await mkdir(join(root, file, ".."), { recursive: true });
    await writeFile(join(root, file), text);
  }
  git("add", ".");
  git("commit", "-qm", message);
  return git("rev-parse", "HEAD");
};

let first: string;
let second: string;
beforeAll(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "code-viva-scope-")));
  git("init", "-q", "-b", "main");
  first = await commit("Sepeti ekle", {
    "api/package.json": "{}",
    "api/src/cart.js": "export const max = 5;\n",
  });
  second = await commit("Sınırı değiştir", { "api/src/cart.js": "export const max = 9;\n" });
  git("checkout", "-qb", "excel");
  await commit("Excel yükle", { "api/src/upload/excel.js": "export const mb = 10;\n" });
  await commit("Notlar", { "README.md": "x\n" });
  git("checkout", "-q", "main");
  await commit("Raporu ekle", { "api/src/report.js": "export const rows = 1;\n" });
  await writeFile(join(root, "api/src/cart.js"), "export const max = 1; // unfinished\n");
});
afterAll(() => rm(root, { recursive: true, force: true }));

const paths = ({ change }: { change: { files: { path: string }[] } }) =>
  change.files.map(({ path }) => path);

test("examines a commit in the code as it was then, without touching the folder", async () => {
  const subject = await resolveScope(root, { kind: "commit", commit: second });
  expect(paths(subject)).toEqual(["src/cart.js"]);
  expect(subject.root.endsWith("/api")).toBe(true);
  expect(await readProjectFile(subject.root, "src/cart.js")).toContain("max = 9");
  expect(await readFile(join(root, "api/src/cart.js"), "utf8")).toContain("unfinished");
  await subject.dispose();
  await expect(readFile(join(subject.root, "src/cart.js"))).rejects.toThrow();
  const start = await resolveScope(root, { kind: "commit", commit: first });
  expect(paths(start)).toEqual(["src/cart.js"]);
  await start.dispose();
});

test("examines a whole branch, but not what happened elsewhere meanwhile", async () => {
  const subject = await resolveScope(root, { kind: "branch", head: "excel", base: "main" });
  expect(paths(subject)).toEqual(["src/upload/excel.js"]);
  await subject.dispose();
});

test("examines a part of the project, whoever changed it", async () => {
  const subject = await resolveScope(root, { kind: "part", paths: ["api/src"] });
  expect(paths(subject)).toEqual(["src/cart.js", "src/report.js"]);
  expect(subject.root).toBe(join(root, "api"));
  await expect(resolveScope(root, { kind: "part", paths: ["docs"] })).rejects.toThrow("kod yok");
});

test("refuses names that are options or do not exist", async () => {
  for (const name of ["--output=x", "nope"]) {
    await expect(resolveScope(root, { kind: "commit", commit: name })).rejects.toThrow(
      "bulunamadı",
    );
  }
});

test("lists what can be examined", async () => {
  expect((await listCommits(root)).map(({ title, files }) => [title, files])).toEqual([
    ["Raporu ekle", 1],
    ["Sınırı değiştir", 1],
    ["Sepeti ekle", 1],
  ]);
  expect(await listParts(root)).toEqual([{ path: "api/src", files: 2, tooBig: false }]);
  expect(commonFolder(["a/b/c.js", "a/b/d/e.js"])).toBe("a/b");
  expect(commonFolder(["x.js", "a/b.js"])).toBe(".");
});

test.each([
  ["https://github.com/a/b", { owner: "a", name: "b" }],
  ["github.com/a/b.git", { owner: "a", name: "b" }],
  ["https://github.com/a/b/pull/12/files", { owner: "a", name: "b", pull: 12 }],
  ["https://github.com/a/b/commit/abcdef1", { owner: "a", name: "b", commit: "abcdef1" }],
  ["https://github.com/a/b/tree/feat/x?tab=1", { owner: "a", name: "b", branch: "feat/x" }],
  ["https://github.com/a/b/tree/--upload-pack=x", { owner: "a", name: "b" }],
  ["https://evil.example/github.com/a/b", undefined],
  ["https://github.com.evil.example/a/b", undefined],
  ["https://github.com/a/..", undefined],
  ["https://github.com/-a/b", undefined],
  ["/Users/me/project", undefined],
])("reads the link %s", (text, expected) => expect(parseRepoLink(text)).toEqual(expected));
