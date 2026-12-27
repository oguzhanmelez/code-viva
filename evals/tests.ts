// Measures whether the model can write the missing test for gaps that were already proven.
// Usage: npm run eval:tests -- [--budget 0.05] [--save evals/results/name.json]
// Needs the sample repositories, which `npm run eval:questions -- --dry` downloads.
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { configuredModel } from "../src/agent/model.ts";
import { writeGapTest } from "../src/agent/test-writer.ts";
import type { DiffLine } from "../src/core/diff-view.ts";
import { createDockerSandbox } from "../src/core/docker-sandbox.ts";
import type { Mutation } from "../src/core/mutation.ts";
import { readProjectFile } from "../src/core/project.ts";
import { verifyBaseline, verifyMutation } from "../src/core/verify.ts";
import type { Example } from "../src/exam/types.ts";
import tasks from "./tasks.json" with { type: "json" };

const { values } = parseArgs({
  options: { budget: { type: "string", default: "0.05" }, save: { type: "string" } },
});
const PROJECTS = ["quick-lru", "python-slugify", "golang-lru"];
const { model, destination } = configuredModel();
const examples = PROJECTS.map(
  (name) => JSON.parse(readFileSync(`content/examples/${name}.json`, "utf8")) as Example,
);
const gapsOf = ({ questions }: Example) =>
  questions.flatMap((question) =>
    question.type === undefined && question.proof ? [{ ...question, proof: question.proof }] : [],
  );
// An equal share for every gap, so that together they stay below the budget.
const share = Number(values.budget) / examples.flatMap(gapsOf).length;

/** The smallest piece around the edit that occurs only once in the file. */
function toMutation(source: string, file: string, diff: DiffLine[]): Mutation {
  const first = diff.findIndex(({ kind }) => kind !== "same");
  const last = diff.findLastIndex(({ kind }) => kind !== "same");
  for (let around = 1; around < diff.length; around++) {
    const part = diff.slice(Math.max(0, first - around), last + 1 + around);
    const join = (without: DiffLine["kind"]) =>
      part
        .filter(({ kind }) => kind !== without)
        .map(({ text }) => text)
        .join("\n");
    const find = join("added");
    if (source.split(find).length === 2) return { file, find, replace: join("removed") };
  }
  throw new Error(`${file}: the edit was not found.`);
}

async function runProject(example: Example) {
  const task = tasks.find(({ name }) => name === example.slug);
  if (!task) throw new Error(`${example.slug} is not in tasks.json.`);
  // A command that names one file would never run a new one.
  const config = { ...task.config, test: task.config.test.replace(/(node --test) \S+$/, "$1") };
  const root = `.viva/evals/repos/${example.slug}`;
  const sandbox = await createDockerSandbox(root, config);
  const results = [];
  try {
    const baseline = await verifyBaseline(sandbox, config);
    if (!baseline.ok) throw new Error(`${example.slug}: ${baseline.reason}`);
    const { durationMs: baselineMs } = baseline;
    for (const { id, file, diff, proof, explanation } of gapsOf(example)) {
      const mutation = toMutation(await readProjectFile(root, file), file, diff);
      const before = await verifyMutation(root, sandbox, config, mutation, baselineMs);
      if (!before.valid || before.outcome.kind !== "survived") throw new Error(`${id}: no gap.`);
      const costs: number[] = [];
      const started = performance.now();
      const test = await writeGapTest({
        model,
        root,
        sandbox,
        config,
        baselineMs,
        gap: { mutation, proof, explanation },
        budgetUsd: share,
        onCost: (cost) => costs.push(cost),
        abortSignal: AbortSignal.timeout(300_000),
      }).catch((cause: Error) => {
        console.error(`${id}: ${cause.message}`);
        return undefined;
      });
      const costUsd = costs.reduce((sum, cost) => sum + cost, 0);
      const seconds = Math.round((performance.now() - started) / 1_000);
      console.error(`${id}: ${test ? "works" : "none"}, ${costs.length} steps, ${seconds} s`);
      results.push({ id, works: test !== undefined, steps: costs.length, costUsd, seconds, test });
    }
  } finally {
    await sandbox.dispose();
  }
  return results;
}

const settled = await Promise.allSettled(examples.map(runProject));
for (const one of settled) if (one.status === "rejected") console.error(one.reason);
const results = settled.flatMap((one) => (one.status === "fulfilled" ? one.value : []));
const totalUsd = results.reduce((sum, { costUsd }) => sum + costUsd, 0);
console.log(
  `${results.filter(({ works }) => works).length}/${results.length} work, ${totalUsd.toFixed(4)} USD`,
);
if (values.save) {
  const date = new Date().toISOString().slice(0, 10);
  writeFileSync(
    values.save,
    `${JSON.stringify({ date, model: destination, totalUsd, results }, null, 2)}\n`,
  );
}
