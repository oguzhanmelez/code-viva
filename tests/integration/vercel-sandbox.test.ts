// The scripts that run on Vercel's machine, tried on a local container that stands in for it.
// The real service is not part of this test.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createVercelSandbox, type Machine } from "../../src/core/vercel-sandbox.ts";

const IMAGE = "node:24-slim";
let root: string;
let container: string;
let images: string[];
let policies: unknown[];
let failCutOff: boolean;

const docker = (args: string[], input?: string | Uint8Array, timeout?: number) =>
  spawnSync("docker", args, {
    maxBuffer: 1 << 26,
    ...(input !== undefined && { input }),
    ...(timeout !== undefined && { timeout }),
  });

async function open(image: string): Promise<Machine> {
  images.push(image);
  container = execFileSync("docker", ["run", "--rm", "-d", IMAGE, "sleep", "600"])
    .toString()
    .trim();
  return {
    async runCommand({ cmd, args, cwd, env = {}, timeoutMs }) {
      const variables = Object.entries(env).flatMap(([name, value]) => ["-e", `${name}=${value}`]);
      const place = cwd ? ["-w", cwd] : [];
      const command = ["exec", "-u", "node", ...place, ...variables, container, cmd, ...args];
      const { status, stdout, stderr } = docker(command, undefined, timeoutMs);
      return { exitCode: status ?? 137, output: async () => `${stdout}${stderr}` };
    },
    async writeFiles(files) {
      for (const { path, content, mode = 0o644 } of files) {
        const script = 'mkdir -p "$1" && cat > "$2" && chmod "$3" "$2"';
        const values = ["sh", dirname(path), path, mode.toString(8)];
        docker(["exec", "-i", "-u", "node", container, "sh", "-c", script, ...values], content);
      }
    },
    async update({ networkPolicy }) {
      if (failCutOff) throw new Error("policy was not applied");
      policies.push(networkPolicy);
      docker(["network", "disconnect", "bridge", container]);
    },
    async delete() {
      docker(["rm", "-f", container]);
      return undefined;
    },
  };
}
const isGone = () => docker(["inspect", container]).status !== 0;

beforeEach(async () => {
  [images, policies, failCutOff] = [[], [], false];
  root = await mkdtemp(join(tmpdir(), "code-viva-machine-"));
  await writeFile(join(root, "value.js"), "module.exports = 1;\n");
  await writeFile(join(root, ".env"), "TOKEN=1\n");
  await symlink("/etc/passwd", join(root, "link.txt"));
});
afterEach(async () => {
  docker(["rm", "-f", container]);
  await rm(root, { recursive: true, force: true });
});
const config = { image: "node:24-alpine", install: "echo done > installed.txt", test: "" };

test("runs like the Docker sandbox: clean every time, offline, ended on time", async () => {
  const sandbox = await createVercelSandbox(open, root, config);
  expect(images).toEqual(["vercel/sandbox/node:24"]);
  expect(policies).toEqual(["deny-all"]);
  const run = (command: string, timeoutMs = 20_000, overlay?: { file: string; content: string }) =>
    sandbox.run({ command, timeoutMs, ...(overlay && { overlay }) });

  const files = await run("ls -A");
  expect(files.output.split("\n").filter(Boolean).sort()).toEqual(["installed.txt", "value.js"]);

  const show = 'node -p "require(\'./value.js\')"; echo "$VIVA_FILE"';
  const changed = await run(show, 20_000, { file: "value.js", content: "module.exports = 2;\n" });
  expect(changed.output).toBe("2\nvalue.js\n");
  await run("echo left > trace.txt; echo left > ~/trace.txt; rm installed.txt");
  const [again, home] = await Promise.all([run(`${show}; ls`), run("ls ~")]);
  expect(again.output).toBe("1\n\ninstalled.txt\nvalue.js\n");
  expect(home.output).toBe("");

  const online = await run(
    "node -e \"fetch('https://registry.npmjs.org').then(() => process.exit(7))\"",
  );
  expect(online.exitCode).toBe(1);
  expect(await run("exit 3")).toMatchObject({ exitCode: 3, timedOut: false });
  // Also ends what the command left running.
  const endless = await run("sleep 300 & while true; do :; done", 2_000);
  expect(endless).toMatchObject({ exitCode: null, timedOut: true });
  // Waits first, so that this run's own time limit is always in the list. Ended programs that
  // nobody has cleared away have no command line, so they do not show up.
  const list = "for f in /proc/[0-9]*/cmdline; do tr '\\0' ' ' < $f; echo; done 2>/dev/null";
  const processes = await run(`sleep 0.5; ${list}`);
  const sleeping = processes.output.split("\n").filter((line) => line.startsWith("sleep "));
  expect(sleeping.map((line) => line.trim()).sort()).toEqual(["sleep 20", "sleep 600"]);

  await sandbox.dispose();
  expect(isGone()).toBe(true);
});

test("keeps no machine that still has a network, and none for a failed installation", async () => {
  failCutOff = true;
  await expect(createVercelSandbox(open, root, config)).rejects.toThrow("policy was not applied");
  expect(isGone()).toBe(true);
  failCutOff = false;
  const broken = { ...config, install: "echo no such package; exit 1" };
  await expect(createVercelSandbox(open, root, broken)).rejects.toThrow("no such package");
  expect(isGone()).toBe(true);
  await expect(
    createVercelSandbox(open, root, { ...config, image: "golang:1-alpine" }),
  ).rejects.toThrow("No virtual machine");
});
