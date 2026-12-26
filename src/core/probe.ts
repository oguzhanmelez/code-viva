import { applyMutation, type Mutation } from "./mutation.ts";
import { readProjectFile } from "./project.ts";
import type { Sandbox } from "./sandbox.ts";

/** A throwaway program that prints `PROBE:` lines, to compare two versions of the code. */
export interface Probe {
  file: string;
  content: string;
  command: string;
}

export type ProbeResult =
  | { kind: "differs"; original: string; mutated: string }
  | { kind: "same"; original: string }
  | { kind: "unusable"; output: string };

const PROBE_TIMEOUT_MS = 30_000;

/** What the unchanged project really does, when a program shows the same thing twice. */
export type CheckResult = { ok: true; output: string } | { ok: false; output: string };

const commandFor = (probe: Probe) =>
  `printf '%s' ${quote(probe.content)} > ${quote(probe.file)} && ${probe.command}`;

const exists = async (root: string, probe: Probe) =>
  (await readProjectFile(root, probe.file).catch(() => undefined)) !== undefined;

/** Runs a small program against the project as it is, to back a claim about it. */
export async function runCheck(root: string, sandbox: Sandbox, probe: Probe): Promise<CheckResult> {
  if (await exists(root, probe)) return { ok: false, output: "The program must be a new file." };
  const run = () => sandbox.run({ command: commandFor(probe), timeoutMs: PROBE_TIMEOUT_MS });
  const [first, second] = await Promise.all([run(), run()]);
  const output = probeLines(first.output);
  if (!output || first.exitCode !== 0) return { ok: false, output: first.output };
  if (output !== probeLines(second.output)) {
    return { ok: false, output: "It prints something different every time." };
  }
  return { ok: true, output };
}

/** Shows whether an edit no test noticed changes behaviour at all. */
export async function runProbe(
  root: string,
  sandbox: Sandbox,
  mutation: Mutation,
  probe: Probe,
): Promise<ProbeResult> {
  if (await exists(root, probe)) {
    return { kind: "unusable", output: "The probe must be a new file." };
  }
  const applied = applyMutation(await readProjectFile(root, mutation.file), mutation);
  if (!applied.ok) return { kind: "unusable", output: applied.reason };

  const command = commandFor(probe);
  const overlay = { file: mutation.file, content: applied.content };
  // The original runs twice: output that changes by itself proves nothing.
  const [first, second, mutated] = await Promise.all([
    sandbox.run({ command, timeoutMs: PROBE_TIMEOUT_MS }),
    sandbox.run({ command, timeoutMs: PROBE_TIMEOUT_MS }),
    sandbox.run({ command, overlay, timeoutMs: PROBE_TIMEOUT_MS }),
  ]);
  const original = probeLines(first.output);
  if (!original || first.exitCode !== 0) return { kind: "unusable", output: first.output };
  if (original !== probeLines(second.output)) {
    return { kind: "unusable", output: "The original prints something different every time." };
  }
  const changed = probeLines(mutated.output) || (mutated.timedOut ? "(never ends)" : "(crashes)");
  if (changed === original) return { kind: "same", original };
  return { kind: "differs", original, mutated: changed };
}

// Only at the start of a line: a stack trace may quote the source of the probe itself.
const probeLines = (output: string): string =>
  [...output.matchAll(/^PROBE:[ \t]*(.*)$/gm)].map((match) => match[1]?.trim()).join("\n");

const quote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;
