import { execFileSync, spawnSync } from "node:child_process";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createDockerSandbox } from "../../src/core/docker-sandbox.ts";
import { detectConfig } from "../../src/core/project.ts";
import type { Sandbox } from "../../src/core/sandbox.ts";

let sandbox: Sandbox;
beforeAll(async () => {
  const root = "tests/fixtures/js";
  sandbox = await createDockerSandbox(root, await detectConfig(root));
});
afterAll(() => sandbox?.dispose());

const run = (command: string, timeoutMs = 20_000) => sandbox.run({ command, timeoutMs });

test("has no network", async () => {
  const code =
    "fetch('https://example.com').then(() => console.log('ONLINE'), () => process.exit(7))";
  const result = await run(`node -e "${code}"`);
  expect(result.exitCode).toBe(7);
  expect(result.output).not.toContain("ONLINE");
});

test("runs without root, capabilities or host variables", async () => {
  process.env.VIVA_TEST_SECRET = "must-not-leak";
  const result = await run("id -u; grep CapEff /proc/self/status; env");
  expect(result.output).toMatch(/^10001$/m);
  expect(result.output).toMatch(/CapEff:\s+0+$/m);
  expect(result.output).not.toContain("must-not-leak");
});

test("does not see the host's files", async () => {
  const result = await run(`ls "${process.cwd()}" /var/run/docker.sock`);
  expect(result.exitCode).not.toBe(0);
  expect(result.output).not.toContain("package.json");
});

test("forgets changes between runs", async () => {
  const overlay = { file: "cart.js", content: "changed" };
  const command = "cat cart.js; touch extra";
  const first = await sandbox.run({ command, overlay, timeoutMs: 20_000 });
  expect(first.output).toBe("changed");
  const second = await run("ls; cat cart.js");
  expect(second.output).toContain("export function shipping");
  expect(second.output).not.toContain("extra");
});

test("survives memory and process bombs", async () => {
  const memory = await run('node -e "const a=[];for(;;)a.push(Buffer.alloc(5e7,1))"', 60_000);
  expect(memory.exitCode).not.toBe(0);
  const forks = await run("i=0; while [ $i -lt 2000 ]; do sleep 5 & i=$((i+1)); done; wait");
  expect(forks.exitCode).not.toBe(0);
  expect((await run("echo alive")).output).toContain("alive");
});

test("kills the container on timeout", async () => {
  const result = await run("echo started; sleep 987", 3_000);
  expect(result).toMatchObject({ timedOut: true, output: expect.stringContaining("started") });
  const names = execFileSync("docker", ["ps", "--format", "{{.Names}}"]).toString().split("\n");
  for (const name of names.filter((n) => n.startsWith("code-viva-"))) {
    // Other suites run in parallel, so a listed container may already be gone: that is fine.
    const { stdout } = spawnSync("docker", ["top", name], { encoding: "utf8" });
    expect(stdout).not.toContain("sleep 987");
  }
});
