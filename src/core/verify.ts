import { parseFailingTests } from "./failures.ts";
import { type ApplyFailure, applyMutation, type Mutation } from "./mutation.ts";
import { type ProjectConfig, readProjectFile } from "./project.ts";
import type { RunResult, Sandbox } from "./sandbox.ts";

export type BaselineResult =
  | { ok: true; durationMs: number }
  | { ok: false; reason: "tests-fail" | "tests-hang" | "unstable"; output: string };

/** What really happened when the mutated project ran. This is the answer key. */
export type Outcome =
  { kind: "caught"; failingTests: string[] } | { kind: "survived" } | { kind: "hangs" };

export type Verdict =
  | { valid: true; outcome: Outcome; runs: number; evidence: string }
  | { valid: false; reason: ApplyFailure | "unreadable-file" | "does-not-compile" | "unstable" };

const RUNS = 2;
const MAX_BASELINE_MS = 120_000;

/** Generous: a slow run must not be mistaken for an endless loop. */
export const timeoutFor = (baselineMs: number): number =>
  Math.min(Math.max(baselineMs * 5, 15_000), MAX_BASELINE_MS);

/** An exam only starts on a project whose own tests pass, repeatedly. */
export async function verifyBaseline(
  sandbox: Sandbox,
  config: ProjectConfig,
): Promise<BaselineResult> {
  const results: RunResult[] = [];
  for (let i = 0; i < RUNS; i++) {
    results.push(await sandbox.run({ command: config.test, timeoutMs: MAX_BASELINE_MS }));
  }
  const failed = results.filter((result) => result.timedOut || result.exitCode !== 0);
  const [first] = failed;
  if (!first) return { ok: true, durationMs: Math.max(...results.map((r) => r.durationMs)) };
  const reason =
    failed.length < results.length ? "unstable" : first.timedOut ? "tests-hang" : "tests-fail";
  return { ok: false, reason, output: first.output };
}

/** Runs the mutation. Anything that cannot be reproduced is not a question. */
export async function verifyMutation(
  root: string,
  sandbox: Sandbox,
  config: ProjectConfig,
  mutation: Mutation,
  baselineMs: number,
): Promise<Verdict> {
  let source: string;
  try {
    source = await readProjectFile(root, mutation.file);
  } catch {
    return { valid: false, reason: "unreadable-file" };
  }
  const applied = applyMutation(source, mutation);
  if (!applied.ok) return { valid: false, reason: applied.reason };

  const overlay = { file: mutation.file, content: applied.content };
  const timeoutMs = timeoutFor(baselineMs);
  if (config.check) {
    const command = config.check.replaceAll("{file}", "$VIVA_FILE");
    const check = await sandbox.run({ command, overlay, timeoutMs });
    if (check.exitCode !== 0) return { valid: false, reason: "does-not-compile" };
  }

  const outcomes: Outcome[] = [];
  let evidence = "";
  for (let i = 0; i < RUNS; i++) {
    const result = await sandbox.run({ command: config.test, overlay, timeoutMs });
    outcomes.push(classify(result));
    evidence = result.output;
  }
  return combine(outcomes, evidence);
}

function classify(result: RunResult): Outcome {
  if (result.timedOut) return { kind: "hangs" };
  if (result.exitCode === 0) return { kind: "survived" };
  return { kind: "caught", failingTests: parseFailingTests(result.output) };
}

function combine(outcomes: Outcome[], evidence: string): Verdict {
  const [first, ...rest] = outcomes;
  if (!first || rest.some((outcome) => outcome.kind !== first.kind)) {
    return { valid: false, reason: "unstable" };
  }
  if (first.kind !== "caught")
    return { valid: true, outcome: first, runs: outcomes.length, evidence };
  // Only tests that failed every time are safe to ask about.
  const failingTests = first.failingTests.filter((name) =>
    rest.every((outcome) => outcome.kind === "caught" && outcome.failingTests.includes(name)),
  );
  return {
    valid: true,
    outcome: { kind: "caught", failingTests },
    runs: outcomes.length,
    evidence,
  };
}
