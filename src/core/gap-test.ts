import { posix } from "node:path";
import { isTestFile } from "./change.ts";
import { parseFailingTests } from "./failures.ts";
import { applyMutation, type Mutation } from "./mutation.ts";
import { type ProjectConfig, readProjectFile } from "./project.ts";
import { quote, type Sandbox } from "./sandbox.ts";
import { timeoutFor } from "./verify.ts";

/** A new test file, meant to notice an edit that the project's own tests let through. */
export interface NewTest {
  file: string;
  content: string;
}

export type NewTestVerdict =
  /** Every test passes on the real code, and something fails on the edited code. */
  | { valid: true; failingTests: string[] }
  | {
      valid: false;
      reason:
        | "not-a-new-test-file"
        | "too-long"
        | "edit-does-not-apply"
        | "fails-on-the-real-code"
        | "misses-the-edit"
        | "never-ends"
        | "unstable";
      output?: string;
    };

const MAX_LENGTH = 12_000;
const RUNS = 2;

/**
 * Decides by running whether a test closes a gap. The caller has already seen that without this
 * file every test passes on both versions, so a failure can only come from the new one.
 */
export async function verifyNewTest(
  root: string,
  sandbox: Sandbox,
  config: ProjectConfig,
  mutation: Mutation,
  { file, content }: NewTest,
  baselineMs: number,
): Promise<NewTestVerdict> {
  const inside = !posix.isAbsolute(file) && posix.normalize(file) === file && !/^\.\./.test(file);
  // Missing files cannot be read, and only those may be written.
  const taken = await readProjectFile(root, file).then(
    () => true,
    () => false,
  );
  if (!inside || taken || !isTestFile(file)) return { valid: false, reason: "not-a-new-test-file" };
  if (content.length > MAX_LENGTH) return { valid: false, reason: "too-long" };
  const applied = applyMutation(await readProjectFile(root, mutation.file), mutation);
  if (!applied.ok) return { valid: false, reason: "edit-does-not-apply" };

  const write = `mkdir -p ${quote(posix.dirname(file))} && printf '%s' ${quote(content)} > ${quote(file)}`;
  const command = `${write} && ${config.test}`;
  const overlay = { file: mutation.file, content: applied.content };
  const timeoutMs = timeoutFor(baselineMs);
  const failing: string[][] = [];
  for (let round = 0; round < RUNS; round++) {
    // What went well once and not the next time depends on luck.
    const unlucky = round > 0 && ({ valid: false, reason: "unstable" } as const);
    const real = await sandbox.run({ command, timeoutMs });
    if (real.timedOut) return unlucky || { valid: false, reason: "never-ends" };
    if (real.exitCode !== 0) {
      return unlucky || { valid: false, reason: "fails-on-the-real-code", output: real.output };
    }
    const edited = await sandbox.run({ command, overlay, timeoutMs });
    if (edited.timedOut) return unlucky || { valid: false, reason: "never-ends" };
    if (edited.exitCode === 0) {
      return unlucky || { valid: false, reason: "misses-the-edit", output: edited.output };
    }
    failing.push(parseFailingTests(edited.output));
  }
  const [first = [], ...rest] = failing;
  return {
    valid: true,
    failingTests: first.filter((name) => rest.every((names) => names.includes(name))),
  };
}
