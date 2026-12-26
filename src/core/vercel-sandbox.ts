import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import type { NetworkPolicy, Sandbox as VercelSandbox } from "@vercel/sandbox";
import { createLimiter } from "./limiter.ts";
import { copyProject, listProjectFiles, type ProjectConfig } from "./project.ts";
import type { Sandbox } from "./sandbox.ts";

/** The part of Vercel's machine that is used here. */
export interface Machine {
  runCommand(command: {
    cmd: string;
    args: string[];
    cwd?: string;
    env?: Record<string, string>;
    timeoutMs: number;
  }): Promise<{ exitCode: number; output: () => Promise<string> }>;
  writeFiles(files: { path: string; content: string | Uint8Array; mode?: number }[]): Promise<void>;
  update(changes: { networkPolicy: NetworkPolicy }): Promise<unknown>;
  /** Answers with the processor time in milliseconds, if that is known. */
  delete(): Promise<number | undefined>;
}
export type OpenMachine = (image: string) => Promise<Machine>;

const BASE = "/var/tmp/viva";
const WORK = `${BASE}/work`;
const MAX_OUTPUT = 200_000;
const INSTALL_MS = 280_000;
export const LIFETIME_MS = 15 * 60_000;
export const VCPUS = 2;
/** While installing, only the package registries can be reached. */
const REGISTRIES: NetworkPolicy = {
  allow: ["registry.npmjs.org", "pypi.org", "files.pythonhosted.org"],
};

/**
 * Runs $1 for at most $2 seconds, then ends it and every program it started. The `timeout`
 * command is no use here: on Vercel's machines it leaves background programs running.
 */
const RUN_WITH_LIMIT = `
setsid sh -c "$1" & group=$!
setsid sh -c 'sleep "$1"; kill -KILL "-$2"' sh "$2" "$group" >/dev/null 2>&1 & guard=$!
wait "$group"; code=$?
kill "$guard" "-$guard" 2>/dev/null
kill -KILL "-$group" 2>/dev/null
exit "$code"`;

export const vercelMachines =
  (credentials: { token: string; teamId: string; projectId: string }): OpenMachine =>
  async (image) => {
    // Loaded here because nothing outside the live site needs it.
    const { Sandbox } = await import("@vercel/sandbox");
    const machine: VercelSandbox = await Sandbox.create({
      ...credentials,
      image,
      timeout: LIFETIME_MS,
      persistent: false,
      resources: { vcpus: VCPUS },
      networkPolicy: REGISTRIES,
    });
    return {
      runCommand: (command) => machine.runCommand(command),
      writeFiles: (files) => machine.writeFiles(files),
      update: (changes) => machine.update(changes),
      delete: async () => {
        // The processor time is only reported for a machine that has stopped.
        await machine.stop().catch(console.error);
        const cpuMs = machine.activeCpuUsageMs;
        await machine.delete();
        return cpuMs;
      },
    };
  };

/** Vercel offers machines for these languages only. Others get questions from reading the code. */
function machineImage(image: string): string {
  const node = image.match(/^node(?::(\d+))?/);
  if (node) {
    const version = node[1] && ["22", "24", "26"].includes(node[1]) ? node[1] : "24";
    return `vercel/sandbox/node:${version}`;
  }
  if (/^python(?::|$)/.test(image)) return "vercel/sandbox/python:3.14";
  throw new Error(`No virtual machine for ${image}.`);
}

/**
 * One virtual machine for one exam. After the installation it is cut off from the network;
 * then every run starts from the same copy of the project, like the Docker sandbox.
 */
export async function createVercelSandbox(
  open: OpenMachine,
  root: string,
  config: ProjectConfig,
): Promise<Sandbox> {
  const machine = await open(machineImage(config.image));
  const env = { HOME: `${BASE}/home`, CI: "1", PIP_BREAK_SYSTEM_PACKAGES: "1" };
  const shell = async (script: string, timeoutMs: number) => {
    const done = await machine.runCommand({ cmd: "sh", args: ["-c", script], env, timeoutMs });
    const output = (await done.output()).slice(-MAX_OUTPUT);
    if (done.exitCode !== 0) throw new Error(`Project setup failed:\n${output.slice(-3_000)}`);
  };
  try {
    await shell(`mkdir -p ${WORK} ${BASE}/home`, 30_000);
    await machine.writeFiles(await readForUpload(root));
    await machine.writeFiles([
      { path: `${BASE}/install.sh`, content: `set -e\n${config.install}\n` },
    ]);
    await shell(`cd ${WORK} && sh ${BASE}/install.sh`, INSTALL_MS);
    // If this fails, so does the whole sandbox: nothing may run with a network.
    await machine.update({ networkPolicy: "deny-all" });
    await shell(`mkdir ${BASE}/clean && cp -a ${WORK} ${BASE}/home ${BASE}/clean/`, 120_000);
  } catch (cause) {
    await machine.delete().catch(console.error);
    throw cause;
  }

  // The runs share one folder, because installed programs remember their path.
  const oneAtATime = createLimiter(1);
  return {
    run: ({ command, overlay, timeoutMs }) =>
      oneAtATime(async () => {
        await shell(
          `cd ${BASE} && rm -rf work home && cp -a clean/work clean/home ${BASE}/`,
          120_000,
        );
        if (overlay) {
          await machine.writeFiles([{ path: `${WORK}/${overlay.file}`, content: overlay.content }]);
        }
        const started = performance.now();
        const done = await machine.runCommand({
          cmd: "sh",
          args: ["-c", RUN_WITH_LIMIT, "sh", command, String(timeoutMs / 1_000)],
          cwd: WORK,
          env: { ...env, VIVA_FILE: overlay?.file ?? "" },
          timeoutMs: timeoutMs + 10_000,
        });
        const durationMs = Math.round(performance.now() - started);
        const timedOut = done.exitCode === 137 && durationMs >= timeoutMs;
        const output = (await done.output()).slice(-MAX_OUTPUT);
        return { exitCode: timedOut ? null : done.exitCode, timedOut, output, durationMs };
      }),
    dispose: async () => {
      await machine.delete();
    },
  };
}

/** The same files as in the Docker sandbox: no secrets, no links that lead outside. */
async function readForUpload(root: string) {
  const copy = await mkdtemp(join(tmpdir(), "code-viva-upload-"));
  try {
    await copyProject(root, await listProjectFiles(root), copy);
    const entries = await readdir(copy, { recursive: true, withFileTypes: true });
    return await Promise.all(
      entries
        .filter((entry) => entry.isFile())
        .map(async (entry) => {
          const path = join(entry.parentPath, entry.name);
          const { mode } = await stat(path);
          const target = `${WORK}/${relative(copy, path)}`;
          return { path: target, content: await readFile(path), mode: mode & 0o777 };
        }),
    );
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
}
