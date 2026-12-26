import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyProject, listProjectFiles, type ProjectConfig } from "./project.ts";
import type { RunResult, Sandbox } from "./sandbox.ts";

const MAX_OUTPUT = 200_000;
const USER = "10001:10001";
const LIMITS = ["--memory", "2g", "--memory-swap", "2g", "--cpus", "2", "--pids-limit", "512"];

/** Builds a throwaway image with dependencies installed, then runs it offline. */
export async function createDockerSandbox(root: string, config: ProjectConfig): Promise<Sandbox> {
  const context = await mkdtemp(join(tmpdir(), "code-viva-"));
  const tag = `code-viva-sandbox:${randomUUID()}`;
  try {
    await mkdir(join(context, "project"));
    await copyProject(root, await listProjectFiles(root), join(context, "project"));
    await writeFile(join(context, "install.sh"), `set -e\n${config.install}\n`);
    await writeFile(join(context, "Dockerfile"), dockerfile(config.image));
    const build = await exec(["build", "--quiet", "--tag", tag, context], { timeoutMs: 280_000 });
    if (build.exitCode !== 0)
      throw new Error(`Project setup failed:\n${build.output.slice(-3000)}`);
  } finally {
    await rm(context, { recursive: true, force: true });
  }

  return {
    async run({ command, overlay, timeoutMs }) {
      const name = `code-viva-${randomUUID()}`;
      const args = ["run", "--rm", "--interactive", "--name", name, "--network", "none", ...LIMITS];
      args.push("--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", USER);
      // Paths and commands travel as variables, so they are never parsed as shell source here.
      args.push("--env", `VIVA_COMMAND=${command}`, "--env", `VIVA_FILE=${overlay?.file ?? ""}`);
      const script = `${overlay ? 'cat > "$VIVA_FILE" && ' : ""}exec sh -c "$VIVA_COMMAND" < /dev/null`;
      args.push(tag, "sh", "-c", script);
      const onTimeout = () => exec(["kill", name], { timeoutMs: 10_000 });
      return exec(args, { timeoutMs, stdin: overlay?.content ?? "", onTimeout });
    },
    async dispose() {
      await exec(["image", "rm", "--force", tag], { timeoutMs: 30_000 });
    },
  };
}

function dockerfile(image: string): string {
  return `FROM ${image}
RUN mkdir -p /home/viva /work && chown -R ${USER} /home/viva /work
ENV HOME=/home/viva CI=1
WORKDIR /work
USER ${USER}
COPY --chown=${USER} project/ /work/
COPY --chown=${USER} install.sh /home/viva/install.sh
RUN sh /home/viva/install.sh
`;
}

interface ExecOptions {
  timeoutMs: number;
  stdin?: string;
  onTimeout?: () => Promise<unknown>;
}

function exec(args: string[], options: ExecOptions): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const child = spawn("docker", args, { stdio: "pipe" });
    let output = "";
    let timedOut = false;
    const collect = (chunk: string) => {
      // Keep the tail: that is where test runners print their summary.
      output = (output + chunk).slice(-MAX_OUTPUT);
    };
    child.stdout.setEncoding("utf8").on("data", collect);
    child.stderr.setEncoding("utf8").on("data", collect);
    const timer = setTimeout(async () => {
      timedOut = true;
      await options.onTimeout?.().catch(() => undefined);
      child.kill("SIGKILL");
    }, options.timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error("Docker could not be started. Is it installed?", { cause: error }));
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      const durationMs = Math.round(performance.now() - started);
      resolve({ exitCode, timedOut, output, durationMs });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(options.stdin ?? "");
  });
}
