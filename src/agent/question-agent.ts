import { type LanguageModel, type ModelMessage, ToolLoopAgent, tool } from "ai";
import { z } from "zod";
import { type Change, isInsideChange, isTestFile } from "../core/change.ts";
import { createLimiter } from "../core/limiter.ts";
import type { Mutation } from "../core/mutation.ts";
import { type ProbeResult, runProbe } from "../core/probe.ts";
import { listProjectFiles, type ProjectConfig, readProjectFile } from "../core/project.ts";
import type { Sandbox } from "../core/sandbox.ts";
import { redactSecrets } from "../core/secrets.ts";
import { type Outcome, type Verdict, verifyMutation } from "../core/verify.ts";
import type { Language } from "../exam/language.ts";
import { TOPICS, type Topic } from "../exam/types.ts";
import { type Check, createCheckTool } from "./check-tool.ts";
import { buildContext, readForModel } from "./context.ts";
import { findListings } from "./listing.ts";
import { instructionsFor, type Task, taskPrompt } from "./prompt.ts";
import {
  type BriefEntry,
  choicesAmong,
  createTellTools,
  plain,
  type RunQuestion,
  type TellQuestion,
} from "./tell-tools.ts";

export interface Question {
  mutation: Mutation;
  topic: Topic;
  question: string;
  explanation: string;
  /** Measured by running the code. Never taken from the model. */
  outcome: Outcome;
  /** Only for edits no test noticed: did behaviour change, and how was that shown? */
  probe?: ProbeResult;
}

export interface Attempt {
  id: string;
  mutation: Mutation;
  /** What the model expected before the code ran. Kept to measure how often it is wrong. */
  prediction: Outcome["kind"];
  result: Verdict | { valid: false; reason: "test-file" | "outside-change" | "duplicate" };
  probe?: ProbeResult;
}

export interface Trace {
  steps: {
    tools: string[];
    /** The host that answered. The same model can behave differently elsewhere. */
    provider: string;
    finishReason: string;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  }[];
  /** Project files the model asked to see, besides those it was given. */
  filesRead: string[];
  attempts: Attempt[];
  /** Programs run to back the answers of "tell" questions. */
  checks: Check[];
  rejectedSubmissions: string[];
  durationMs: number;
}

export interface Generated {
  questions: Question[];
  runs: RunQuestion[];
  tells: TellQuestion[];
  brief: BriefEntry[];
  trace: Trace;
  error?: unknown;
}

export interface GenerateOptions {
  model: LanguageModel;
  root: string;
  /** Left out when the project cannot be run; then only "tell" questions are possible. */
  sandbox?: Sandbox;
  config: ProjectConfig;
  baselineMs: number;
  change: Change;
  /** What to prepare and what to look at. */
  task: Task;
  /** Reduced after every step. Share one object between exams to cap them together. */
  budget?: { remainingUsd: number };
  /** Called with the number of edits tried so far. */
  onTry?: (tried: number) => void;
  abortSignal?: AbortSignal;
}

const MAX_STEPS = 16;
const EXTRA_STEPS = { runs: 5, tells: 4, brief: 2 };
/** Added to the description of every edit. */
export const ASKED_ABOUT_TESTS: Record<Language, string> = {
  tr: "Projenin testleri bunu fark eder mi?",
  en: "Would the project's tests notice?",
};
const DEFAULT_BUDGET_USD = 0.05;
const MAX_PARALLEL_RUNS = 3;
/** Steps a model may spend on reading before it has to try something. */
const MAX_READING_STEPS = 4;
/** Steps kept free at the end for handing in the questions. */
const RESERVED_STEPS = 3;
/** How often a model that stopped before handing in everything is told to go on. */
const MAX_REMINDERS = 2;
const REMINDER =
  "You stopped before handing in everything. Think briefly, then call a tool right away.";

export async function generateQuestions(options: GenerateOptions): Promise<Generated> {
  const { model, root, config, baselineMs, change, task, abortSignal } = options;
  const { counts, language = "tr" } = task;
  const started = performance.now();
  const count = counts.edits;
  const maxSteps =
    MAX_STEPS +
    (counts.runs > 0 ? EXTRA_STEPS.runs : 0) +
    (counts.tells > 0 ? EXTRA_STEPS.tells : 0) +
    (counts.brief ? EXTRA_STEPS.brief : 0);
  const maxAttempts = count * 4;
  const budget = options.budget ?? { remainingUsd: DEFAULT_BUDGET_USD };
  const trace: Trace = {
    steps: [],
    filesRead: [],
    attempts: [],
    checks: [],
    rejectedSubmissions: [],
    durationMs: 0,
  };
  const inFinalSteps = () => trace.steps.length >= maxSteps - RESERVED_STEPS;
  let questions: Question[] = [];
  const limit = createLimiter(MAX_PARALLEL_RUNS);
  const sandbox: Sandbox = options.sandbox ?? {
    run: async () => ({ exitCode: 1, timedOut: false, output: "Cannot run.", durationMs: 0 }),
    dispose: async () => undefined,
  };
  const canRun = options.sandbox !== undefined;

  async function examine(mutation: Mutation): Promise<Attempt["result"]> {
    if (isTestFile(mutation.file)) return { valid: false, reason: "test-file" };
    const source = await readProjectFile(root, mutation.file).catch(() => "");
    if (
      source.includes(mutation.find) &&
      !isInsideChange(change, mutation.file, source, mutation.find)
    ) {
      return { valid: false, reason: "outside-change" };
    }
    return limit(() => verifyMutation(root, sandbox, config, mutation, baselineMs));
  }

  const { checkTool, checks } = createCheckTool(root, {
    ...sandbox,
    run: (run) => limit(() => sandbox.run(run)),
  });
  trace.checks = checks;
  // A single choice question belongs to what the developer asked for.
  const roomForList = choicesAmong(counts.tells) > (task.focus ? 1 : 0);
  const listings = roomForList ? await findListings(root, change) : [];
  const tell = createTellTools({
    root,
    change,
    checks,
    language,
    tellCount: counts.tells,
    runCount: counts.runs,
    listings,
    lastChance: inFinalSteps,
    onRejected: (problems) => trace.rejectedSubmissions.push(...problems),
  });
  const editsDone = () => count === 0 || questions.length > 0;
  /** The tools that hand in what is still missing. */
  const openSubmissions = () => [
    ...(counts.runs > 0 && tell.runs().length === 0 ? (["submit_run_questions"] as const) : []),
    ...(counts.tells > 0 && tell.tells().length === 0 ? (["submit_tell_questions"] as const) : []),
    ...(counts.brief && tell.brief().length === 0 ? (["submit_brief"] as const) : []),
  ];
  const allDone = () => editsDone() && openSubmissions().length === 0;
  const outOfSteps = () => trace.steps.length >= maxSteps;
  const outOfMoney = () => budget.remainingUsd <= 0;

  const agent = new ToolLoopAgent({
    model,
    instructions: instructionsFor(counts, language),
    // Includes thinking; a lower cap cut a model off before it could act.
    maxOutputTokens: 20_000,
    prepareStep: () => {
      const stepNumber = trace.steps.length;
      const reading = ["read_file", "search_code"] as const;
      const open = openSubmissions();
      const checking = canRun && open.length > 0 ? (["check_claim"] as const) : [];
      const trying = editsDone() ? [] : (["try_mutation"] as const);
      const editing = editsDone() ? [] : (["probe_behaviour", "submit_questions"] as const);
      if (stepNumber >= maxSteps - RESERVED_STEPS) return { activeTools: [...editing, ...open] };
      const idle = trace.attempts.length + checks.length === 0;
      if (stepNumber >= MAX_READING_STEPS && idle && trying.length + checking.length > 0) {
        return { activeTools: [...trying, ...checking] };
      }
      return { activeTools: [...reading, ...trying, ...editing, ...checking, ...open] };
    },
    stopWhen: [outOfSteps, allDone, outOfMoney],
    onStepEnd: ({ toolCalls, usage, finishReason, providerMetadata }) => {
      const billed = providerMetadata?.openrouter?.usage as { cost?: number } | undefined;
      budget.remainingUsd -= billed?.cost ?? 0;
      trace.steps.push({
        tools: toolCalls.map((call) => call.toolName),
        provider: String(providerMetadata?.openrouter?.provider ?? "unknown"),
        finishReason,
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        costUsd: billed?.cost ?? 0,
      });
    },
    tools: {
      ...tell.tools,
      check_claim: checkTool,
      read_file: tool({
        description: "Read a project file, optionally only some lines.",
        inputSchema: z.object({
          path: z.string(),
          from: z.number().int().min(1).optional(),
          to: z.number().int().min(1).optional(),
        }),
        execute: ({ path, from, to }) => {
          if (!trace.filesRead.includes(path)) trace.filesRead.push(path);
          return readForModel(root, path, from, to);
        },
      }),
      search_code: tool({
        description: "Find lines that contain an exact text, across the project.",
        inputSchema: z.object({ text: z.string().min(2) }),
        execute: ({ text }) => searchCode(root, text),
      }),
      try_mutation: tool({
        description: "Execute one edit in the sandbox and learn what the tests really do.",
        inputSchema: z.object({
          file: z.string(),
          find: z.string().describe("Exact text that occurs once in the file"),
          replace: z.string(),
          prediction: z
            .enum(["caught", "survived", "hangs"])
            .describe("Your expectation: a test fails, every test still passes, or it never ends"),
        }),
        execute: async ({ prediction, ...mutation }) => {
          if (trace.attempts.length >= maxAttempts) {
            return { error: "No attempts left. Submit the best valid edits you have." };
          }
          const duplicate = trace.attempts.some(
            (attempt) => JSON.stringify(attempt.mutation) === JSON.stringify(mutation),
          );
          const id = `m${trace.attempts.length + 1}`;
          // Registered before the run, so parallel calls see each other.
          const attempt: Attempt = {
            id,
            mutation,
            prediction,
            result: { valid: false, reason: "duplicate" },
          };
          trace.attempts.push(attempt);
          options.onTry?.(trace.attempts.length);
          if (!duplicate) attempt.result = await examine(mutation);
          const { result } = attempt;
          if (!result.valid) return { id, valid: false, reason: result.reason };
          const evidence = redactSecrets(result.evidence).slice(-1_500);
          return { id, valid: true, outcome: result.outcome, test_output: evidence };
        },
      }),
      probe_behaviour: tool({
        description:
          "For an edit that no test noticed: run a small program against the original and the edited code, to show whether behaviour differs at all.",
        inputSchema: z.object({
          id: z.string().describe("Id returned by try_mutation"),
          file: z.string().describe("New file, placed where it can import the project"),
          content: z.string().describe("Prints results as lines that start with 'PROBE: '"),
          command: z.string().describe("Runs the file, for example: node probe.mjs"),
        }),
        execute: async ({ id, ...probe }) => {
          const attempt = trace.attempts.find((candidate) => candidate.id === id);
          if (!attempt?.result.valid || attempt.result.outcome.kind !== "survived") {
            return { error: "Only edits that no test noticed can be probed." };
          }
          const result = await runProbe(root, sandbox, attempt.mutation, probe);
          // A later failed try must not erase a difference that was already shown.
          if (attempt.probe?.kind !== "differs") attempt.probe = result;
          return Object.fromEntries(
            Object.entries(result).map(([key, value]) => [key, redactSecrets(value).slice(-1_500)]),
          );
        },
      }),
      submit_questions: tool({
        description: "Finish the exam with the chosen edits.",
        inputSchema: z.object({
          questions: z.array(
            z.object({
              id: z.string().describe("Id returned by try_mutation"),
              topic: z.enum(TOPICS),
              edit: z.string().describe("What the edit changes. A statement, never a question"),
              explanation: z.string(),
            }),
          ),
        }),
        execute: async ({ questions: submitted }) => {
          const valid = trace.attempts.filter((attempt) => attempt.result.valid).length;
          const exhausted = inFinalSteps() || trace.attempts.length >= maxAttempts;
          const wanted = exhausted ? Math.min(count, valid) : count;
          const problems = [];
          if (submitted.length !== wanted) problems.push(`Submit exactly ${wanted} questions.`);
          if (new Set(submitted.map((q) => q.id)).size !== submitted.length) {
            problems.push("Use every id once.");
          }
          const accepted = submitted.flatMap(({ id, edit, ...rest }): Question[] => {
            const attempt = trace.attempts.find((candidate) => candidate.id === id);
            if (!attempt?.result.valid) {
              problems.push(`${id} is not a valid edit.`);
              return [];
            }
            const { outcome } = attempt.result;
            // The choices are about the tests, so the question itself is always the same.
            if (edit.includes("?")) problems.push(`${id}: describe the edit without a question.`);
            const text = { ...rest, question: `${edit.trim()} ${ASKED_ABOUT_TESTS[language]}` };
            if (edit.trim().length < 15 || text.explanation.trim().length < 40) {
              problems.push(`${id}: question or explanation is too short.`);
            }
            const tests = outcome.kind === "caught" ? outcome.failingTests : [];
            if (tests.some((name) => text.question.includes(name))) {
              problems.push(`${id}: the question gives the answer away by naming a test.`);
            }
            const { mutation, probe } = attempt;
            if (outcome.kind === "survived" && (!probe || probe.kind === "unusable")) {
              problems.push(`${id}: no test noticed it, so call probe_behaviour first.`);
            }
            const repeated =
              probe?.kind === "differs" &&
              tell.runs().some(({ output }) => plain(output) === plain(probe.original));
            if (repeated && !exhausted) {
              problems.push(`${id}: a run question already shows this. Choose another edit.`);
            }
            return [{ ...text, mutation, outcome, ...(probe && { probe }) }];
          });
          // With one dominant outcome, always giving the same answer would pass the exam.
          const kinds = accepted.map((question) => question.outcome.kind);
          const most = Math.ceil(submitted.length / 2);
          for (const kind of new Set(kinds)) {
            const others = trace.attempts.filter(
              ({ result }) => result.valid && result.outcome.kind !== kind,
            ).length;
            const same = kinds.filter((candidate) => candidate === kind).length;
            if (same > most && others >= submitted.length - most) {
              problems.push(`Use at most ${most} edits with the outcome "${kind}".`);
            }
          }
          if (problems.length > 0) {
            trace.rejectedSubmissions.push(...problems);
            return { accepted: false, problems };
          }
          questions = accepted;
          return {
            accepted: true,
            ...(openSubmissions().length > 0 && { next: openSubmissions() }),
          };
        },
      }),
    },
  });

  const context = await buildContext(root, change);
  const prompt = taskPrompt(context, task, listings);
  let error: unknown;
  try {
    const messages: ModelMessage[] = [{ role: "user", content: prompt }];
    // A model sometimes spends a whole step thinking, or answers in prose, and the loop ends.
    for (let reminders = 0; reminders <= MAX_REMINDERS; reminders++) {
      const result = await agent.generate({ messages, ...(abortSignal && { abortSignal }) });
      if (allDone() || outOfSteps() || outOfMoney()) break;
      const answered = result.responseMessages;
      // The last message holds only the unfinished thinking; leave it out.
      messages.push(...answered.slice(0, answered.at(-1)?.role === "assistant" ? -1 : undefined));
      messages.push({ role: "user", content: REMINDER });
    }
  } catch (cause) {
    error = cause; // The trace of a failed exam is worth keeping.
  }
  trace.durationMs = Math.round(performance.now() - started);
  return {
    questions,
    runs: tell.runs(),
    tells: tell.tells(),
    brief: tell.brief(),
    trace,
    ...(error !== undefined && { error }),
  };
}

async function searchCode(root: string, text: string): Promise<string> {
  const hits: string[] = [];
  for (const path of await listProjectFiles(root)) {
    const source = await readProjectFile(root, path).catch(() => "");
    if (source.includes("\0")) continue;
    for (const [index, line] of source.split("\n").entries()) {
      if (line.includes(text)) hits.push(`${path}:${index + 1}| ${line.slice(0, 200)}`);
      if (hits.length === 50) return redactSecrets(`${hits.join("\n")}\n[more results omitted]`);
    }
  }
  return redactSecrets(hits.join("\n")) || "No match.";
}
