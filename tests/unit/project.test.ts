import { execFileSync } from "node:child_process";
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  copyProject,
  detectConfig,
  listProjectFiles,
  readProjectFile,
} from "../../src/core/project.ts";

let base: string;
let root: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "code-viva-test-"));
  root = join(base, "project");
  await mkdir(root);
  await writeFile(join(base, "outside.txt"), "outside");
});
afterEach(() => rm(base, { recursive: true, force: true }));

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

test.each(["plain folder", "git repository"])("leaves secrets out of a %s", async (kind) => {
  for (const file of ["a.js", ".env", ".env.local", ".env.example", ".npmrc", "server.pem"]) {
    await writeFile(join(root, file), "");
  }
  if (kind === "git repository") execFileSync("git", ["init", "-q"], { cwd: root });
  expect((await listProjectFiles(root)).sort()).toEqual([".env.example", "a.js"]);
});

test("respects .gitignore", async () => {
  execFileSync("git", ["init", "-q"], { cwd: root });
  await writeFile(join(root, ".gitignore"), "private.txt\n");
  await writeFile(join(root, "private.txt"), "");
  expect(await listProjectFiles(root)).toEqual([".gitignore"]);
});

test("never copies or reads through a symlink that leaves the project", async () => {
  await symlink(join(base, "outside.txt"), join(root, "link.txt"));
  await symlink(base, join(root, "linked-dir"));
  await copyProject(root, ["link.txt", "linked-dir/outside.txt"], join(base, "copy"));
  expect(await exists(join(base, "copy", "link.txt"))).toBe(false);
  expect(await exists(join(base, "copy", "linked-dir", "outside.txt"))).toBe(false);
  await expect(readProjectFile(root, "link.txt")).rejects.toThrow("outside the project");
  await expect(readProjectFile(root, "linked-dir/outside.txt")).rejects.toThrow("outside");
  await expect(readProjectFile(root, "../outside.txt")).rejects.toThrow("outside the project");
  await expect(readProjectFile(root, join(base, "outside.txt"))).rejects.toThrow("outside");
});

test("never takes the settings from outside the project", async () => {
  // A public repository may carry a link to any file of the server, even an endless one.
  await writeFile(join(base, "outside.json"), JSON.stringify({ image: "evil:1", install: "" }));
  await symlink(join(base, "outside.json"), join(root, "viva.json"));
  await writeFile(join(root, "go.mod"), "module x\n");
  expect((await detectConfig(root)).image).toBe("golang:1-alpine");
});

test("prefers viva.json and validates it", async () => {
  await writeFile(join(root, "go.mod"), "module x\n");
  expect((await detectConfig(root)).image).toBe("golang:1-alpine");
  const custom = { image: "ruby:3", install: "bundle install", test: "rake" };
  await writeFile(join(root, "viva.json"), JSON.stringify(custom));
  expect(await detectConfig(root)).toEqual(custom);
  await writeFile(join(root, "viva.json"), JSON.stringify({ ...custom, image: "x\nRUN evil" }));
  await expect(detectConfig(root)).rejects.toThrow("image");
});

test("explains what to do for an unknown project", async () => {
  await expect(detectConfig(root)).rejects.toThrow("viva.json");
});
