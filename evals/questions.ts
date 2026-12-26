// Measures how well models write questions. Usage:
//   npm run eval:questions -- --models a/b,c/d [--tasks p-limit,humanize] [--count 4]
//     [--save evals/results/name.json]  keeps every edit, so that the numbers can be checked
//     [--dry]                           only runs the projects' own tests, costs nothing
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { createModel } from "../src/agent/model.ts";
import { generateQuestions, type Question, type Trace } from "../src/agent/question-agent.ts";
import { wholeFiles } from "../src/core/change.ts";
import { createDockerSandbox } from "../src/core/docker-sandbox.ts";
import { createLimiter } from "../src/core/limiter.ts";
import type { Sandbox } from "../src/core/sandbox.ts";
import { verifyBaseline } from "../src/core/verify.ts";
import tasks from "./tasks.json" with { type: "json" };

const { values } = parseArgs({
  options: {
    models: { type: "string" },
    tasks: { type: "string" },
    count: { type: "string", default: "4" },
    budget: { type: "string", default: "0.05" },
    out: { type: "string", default: ".viva/evals" },
    save: { type: "string" },
    dry: { type: "boolean", default: false },
  },
});
const models = values.models?.split(",") ?? [];
const names = values.tasks?.split(",");
const selected = tasks.filter((task) => !names || names.includes(task.name));
const count = Number(values.count);
mkdirSync(`${values.out}/repos`, { recursive: true });
mkdirSync(`${values.out}/runs`, { recursive: true });

const sum = (numbers: number[]) => numbers.reduce((total, value) => total + value, 0);

interface Run {
  model: string;
  task: string;
  requested: number;
  questions: Question[];
  trace?: Trace;
  error?: string;
}

// OpenRouter reserves the worst-case cost of running requests, so only a few may run at once.
const requests = createLimiter(5);
const budget = { remainingUsd: Number(values.budget) };

// Shared by every model: an overloaded machine could make a slow test look like an endless loop.
const limit = createLimiter(4);

async function runTask(task: (typeof tasks)[number]): Promise<Run[]> {
  const root = `${values.out}/repos/${task.name}`;
  if (!existsSync(root)) {
    execFileSync("git", ["init", "-q", root]);
    execFileSync("git", ["fetch", "-q", "--depth", "1", task.repo, task.commit], { cwd: root });
    execFileSync("git", ["checkout", "-q", "FETCH_HEAD"], { cwd: root });
  }
  const docker = await createDockerSandbox(root, task.config);
  const sandbox: Sandbox = { ...docker, run: (options) => limit(() => docker.run(options)) };
  try {
    const baseline = await verifyBaseline(sandbox, task.config);
    if (!baseline.ok) {
      throw new Error(`${task.name}: ${baseline.reason}\n${baseline.output.slice(-1500)}`);
    }
    console.error(`${task.name}: baseline ${baseline.durationMs} ms`);
    if (values.dry) return [];
    const change = await wholeFiles(root, task.files);
    const shared = { root, sandbox, config: task.config, baselineMs: baseline.durationMs, change };
    return await Promise.all(
      models.map((id) =>
        requests(async (): Promise<Run> => {
          const run: Run = { model: id, task: task.name, requested: count, questions: [] };
          if (budget.remainingUsd <= 0) run.error = "Skipped: the budget is used up.";
          else {
            const abortSignal = AbortSignal.timeout(420_000);
            const model = createModel(id);
            const result = await generateQuestions({
              ...shared,
              model,
              task: { counts: { edits: count, runs: 0, tells: 0, brief: false } },
              budget,
              abortSignal,
            });
            run.questions = result.questions;
            run.trace = result.trace;
            if (result.error) run.error = String(result.error).slice(0, 500);
          }
          const file = `${id.replace("/", "_")}--${task.name}.json`;
          writeFileSync(`${values.out}/runs/${file}`, JSON.stringify(run, null, 2));
          console.error(
            `${task.name} ${id}: ${run.questions.length}/${count} ${run.error ?? ""} [${budget.remainingUsd.toFixed(4)} USD left]`,
          );
          return run;
        }),
      ),
    );
  } finally {
    await docker.dispose();
  }
}

const settled = await Promise.allSettled(selected.map(runTask));
for (const result of settled) if (result.status === "rejected") console.error(result.reason);
const runs = settled.flatMap((result) => (result.status === "fulfilled" ? result.value : []));

const percent = (part: number, whole: number) =>
  whole ? `${Math.round((100 * part) / whole)}%` : "-";
console.table(
  Object.fromEntries(
    models.map((id) => {
      const own = runs.filter((run) => run.model === id);
      const attempts = own.flatMap((run) => run.trace?.attempts ?? []);
      const valid = attempts.flatMap(({ prediction, result }) =>
        result.valid ? [{ prediction, actual: result.outcome.kind }] : [],
      );
      const wrong = valid.filter(({ prediction, actual }) => prediction !== actual).length;
      const questions = own.flatMap((run) => run.questions);
      const steps = own.flatMap((run) => run.trace?.steps ?? []);
      const cost = sum(steps.map((step) => step.costUsd));
      const row = {
        questions: `${questions.length}/${sum(own.map((run) => run.requested))}`,
        validEdits: `${valid.length}/${attempts.length}`,
        wrongPredictions: `${wrong}/${valid.length} (${percent(wrong, valid.length)})`,
        provenGaps: questions.filter((q) => q.probe?.kind === "differs").length,
        harmless: questions.filter((q) => q.probe?.kind === "same").length,
        errors: own.filter((run) => run.error).length,
        usdPerExam: own.length ? (cost / own.length).toFixed(4) : "-",
        secondsPerExam: own.length
          ? Math.round(sum(own.map((run) => run.trace?.durationMs ?? 0)) / own.length / 1000)
          : "-",
      };
      return [id, row];
    }),
  ),
);

if (values.save) {
  const results = models.map((model) => {
    const own = runs.filter((run) => run.model === model);
    const edits = own.flatMap(({ task, trace }) =>
      (trace?.attempts ?? []).map(({ mutation, prediction, result }) => ({
        task,
        ...mutation,
        prediction,
        // "invalid" edits never reach a developer; they are kept to show what was sorted out.
        actual: result.valid ? result.outcome.kind : `invalid: ${result.reason}`,
      })),
    );
    const valid = edits.filter(({ actual }) => !actual.startsWith("invalid"));
    const frequency = (kind: string) => valid.filter(({ actual }) => actual === kind).length;
    return {
      model,
      exams: own.length,
      failedExams: own.filter((run) => run.error).map(({ task, error }) => ({ task, error })),
      edits: edits.length,
      validEdits: valid.length,
      wrongPredictions: valid.filter(({ prediction, actual }) => prediction !== actual).length,
      /** What somebody gets wrong who always gives the most common answer. */
      wrongWhenAlwaysTheSame:
        valid.length - Math.max(...["caught", "survived", "hangs"].map(frequency)),
      usd: Number(
        sum(own.flatMap((run) => run.trace?.steps ?? []).map((step) => step.costUsd)).toFixed(4),
      ),
      all: edits,
    };
  });
  mkdirSync(dirname(values.save), { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  writeFileSync(values.save, `${JSON.stringify({ date, results }, null, 2)}\n`);
}
