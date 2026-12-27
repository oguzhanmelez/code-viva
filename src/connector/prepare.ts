import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { LanguageModel } from "ai";
import type { Counts } from "../agent/prompt.ts";
import { generateQuestions, type Question, type Trace } from "../agent/question-agent.ts";
import type { RunQuestion, TellQuestion } from "../agent/tell-tools.ts";
import { type Change, isTestFile } from "../core/change.ts";
import { renderMutation } from "../core/diff-view.ts";
import { createDockerSandbox } from "../core/docker-sandbox.ts";
import { locateQuote, type Quote, renderQuote } from "../core/evidence.ts";
import {
  copyProject,
  detectConfig,
  listProjectFiles,
  type ProjectConfig,
  readProjectFile,
} from "../core/project.ts";
import type { Sandbox } from "../core/sandbox.ts";
import { verifyBaseline } from "../core/verify.ts";
import { language, say } from "../exam/language.ts";
import type {
  ExamDetails,
  ExamQuestion,
  Prediction,
  Preparation,
  Scenario,
  Telling,
  Topic,
} from "../exam/types.ts";
import { VivaError } from "./errors.ts";

const run = promisify(execFile);
const SMALL_CHANGE_LINES = 15;
const TIME_LIMIT_MS = 10 * 60_000;

/** How the code can be examined, from most to least. */
type Means = "tests" | "programs" | "reading";

/** Most questions are about how the work was built and behaves; one shows what the tests miss. */
export function planExam(means: Means, small: boolean): Counts {
  const plans: Record<Means, Omit<Counts, "brief">> = {
    tests: small ? { runs: 1, edits: 1, tells: 1 } : { runs: 1, edits: 1, tells: 3 },
    programs: small ? { runs: 1, edits: 0, tells: 2 } : { runs: 2, edits: 0, tells: 3 },
    reading: { runs: 0, edits: 0, tells: small ? 2 : 4 },
  };
  return { ...plans[means], brief: true };
}

const testsSkipped = () => ({
  none: say(
    "Projede çalıştırılacak test bulunamadı, bu yüzden test açığı sorusu yok.",
    "The project has no tests to run, so there is no question about test gaps.",
  ),
  "tests-fail": say(
    "Projenin testleri kapalı ortamda geçmedi (internet yok, bellek 2 GB), bu yüzden test açığı sorusu yok.",
    "The project's tests did not pass in the closed sandbox (no internet, 2 GB of memory), so there is no question about test gaps.",
  ),
  "tests-hang": say(
    "Projenin testleri iki dakikada bitmedi, bu yüzden test açığı sorusu yok.",
    "The project's tests did not finish in two minutes, so there is no question about test gaps.",
  ),
  unstable: say(
    "Projenin testleri bir geçti bir kaldı. Sonucu değişen testle doğru cevap bulunamaz, bu yüzden test açığı sorusu yok.",
    "The project's tests passed once and failed once. Tests that change their mind cannot settle an answer, so there is no question about test gaps.",
  ),
});
const notRunnable = () =>
  say(
    "Proje kapalı ortamda çalıştırılamadı. Sorular yalnızca koda dayanıyor, hiçbir cevap çalıştırılarak denenmedi. viva.json ekleyerek nasıl kurulacağını söyleyebilirsin.",
    "The project could not run in the closed sandbox. The questions rest on the code alone; no answer was tried by running it. You can add a viva.json that says how to install it.",
  );

export type OpenSandbox = (root: string, config: ProjectConfig) => Promise<Sandbox>;

export interface PrepareOptions {
  root: string;
  /** Shown as the title. The folder may be a temporary copy with another name. */
  project: string;
  change: Change;
  wholePart: boolean;
  focus?: string | undefined;
  model: LanguageModel;
  weakTopics: Topic[];
  /** Where the code runs: Docker on a laptop, a virtual machine on the live site. */
  openSandbox?: OpenSandbox | undefined;
  /** What the model may cost at most. */
  budgetUsd?: number | undefined;
  onStage: (stage: Preparation["stage"]) => void;
  onTry: (tried: number) => void;
  /** What the model did and what it cost, also when no question came out of it. */
  onTrace: (trace: Trace) => Promise<void>;
}

export interface PreparedExam {
  questions: ExamQuestion[];
  details: ExamDetails;
}

/** From code to proven questions. The model writes them; only runs and quotes decide. */
export async function prepareQuestions(options: PrepareOptions): Promise<PreparedExam> {
  const { change, model, project, weakTopics, wholePart, focus, onStage, onTry, onTrace } = options;
  const open = options.openSandbox ?? createDockerSandbox;
  onStage("setup");
  // Work goes on meanwhile; the questions must match one state of the code.
  const root = await copySnapshot(options.root);
  let sandbox: Sandbox | undefined;
  try {
    let means: Means = "reading";
    let note: string | undefined = notRunnable();
    let baselineMs = 0;
    const config = await detectConfig(root).catch(() => undefined);
    if (config) sandbox = await openIfPossible(open, root, config);
    if (config && sandbox) {
      onStage("baseline");
      const tested = config.test !== "" && (await hasTests(root));
      const baseline = tested ? await verifyBaseline(sandbox, config) : undefined;
      means = baseline?.ok ? "tests" : "programs";
      note = baseline?.ok ? undefined : testsSkipped()[baseline?.reason ?? "none"];
      if (baseline?.ok) baselineMs = baseline.durationMs;
    }

    onStage("questions");
    const { questions, runs, tells, brief, trace, error } = await generateQuestions({
      model,
      root,
      ...(sandbox && { sandbox }),
      config: config ?? { image: "", install: "", test: "" },
      baselineMs,
      change,
      task: {
        counts: planExam(means, changedLines(change) < SMALL_CHANGE_LINES),
        weakTopics,
        wholePart,
        language: language(),
        ...(focus && { focus }),
      },
      onTry,
      ...(options.budgetUsd && { budget: { remainingUsd: options.budgetUsd } }),
      abortSignal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    await onTrace(trace);
    if (questions.length + runs.length + tells.length === 0) {
      throw new VivaError(
        error
          ? say(
              "AI modeline ulaşılamadı ya da model yarıda kaldı.",
              "The AI model could not be reached or stopped halfway.",
            )
          : say(
              "Bu koddan kanıtlanmış bir soru çıkmadı.",
              "No proven question came out of this code.",
            ),
        error,
      );
    }
    // From the product to the details: first how it was built, then what the code does.
    const isChoice = ({ aspect }: TellQuestion) => aspect === "choice";
    const explained = (own: TellQuestion[]) =>
      own.map((question) => toTelling(root, project, question));
    const finished = await Promise.all([
      ...explained(tells.filter(isChoice)),
      ...runs.map((question) => toScenario(root, project, question)),
      ...questions.map((question) => toPrediction(root, project, question)),
      ...explained(tells.filter((question) => !isChoice(question))),
    ]);
    const sheet = await Promise.all(
      brief.map(async (entry) => ({ ...entry, evidence: await showQuotes(root, entry.evidence) })),
    );
    const details = { ...(sheet.length > 0 && { brief: sheet }), ...(note && { note }) };
    return { questions: finished, details };
  } finally {
    await sandbox?.dispose();
    await rm(root, { recursive: true, force: true });
  }
}

/** Undefined when the project cannot be installed. Questions about the code still work then. */
export async function openIfPossible(
  open: OpenSandbox,
  root: string,
  config: ProjectConfig,
): Promise<Sandbox | undefined> {
  try {
    return await open(root, config);
  } catch (cause) {
    const { message } = cause as Error;
    if (/docker daemon|Docker could not be started/i.test(message)) {
      throw new VivaError(
        say(
          "Docker çalışmıyor. Docker'ı açıp tekrar dene.",
          "Docker is not running. Start Docker and try again.",
        ),
        cause,
      );
    }
    console.error(message);
    return undefined;
  }
}

/** A `viva.json` says what to run; otherwise an empty test run would look like success. */
async function hasTests(root: string): Promise<boolean> {
  const files = await listProjectFiles(root);
  return files.includes("viva.json") || files.some(isTestFile);
}

const changedLines = (change: Change) =>
  change.files
    .flatMap(({ ranges }) => ranges)
    .reduce((total, { start, end }) => total + end - start + 1, 0);

export async function copySnapshot(root: string): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "code-viva-snapshot-"));
  await copyProject(root, await listProjectFiles(root), folder);
  // The copy holds exactly the listed files; as a repository it keeps listing all of them.
  await run("git", ["init", "-q"], { cwd: folder });
  await run("git", ["add", "--all", "--force"], { cwd: folder });
  return folder;
}

async function toPrediction(
  root: string,
  project: string,
  { mutation, topic, question, explanation, outcome, probe }: Question,
): Promise<Prediction> {
  return {
    id: randomUUID(),
    project,
    topic,
    file: mutation.file,
    question,
    diff: renderMutation(await readProjectFile(root, mutation.file), mutation),
    outcome: outcome.kind,
    failingTests: outcome.kind === "caught" ? outcome.failingTests : [],
    explanation,
    ...(probe?.kind === "differs" && {
      proof: { original: probe.original, mutated: probe.mutated },
      edit: mutation,
    }),
  };
}

async function toTelling(
  root: string,
  project: string,
  { evidence, ...question }: TellQuestion,
): Promise<Telling> {
  return {
    id: randomUUID(),
    type: "tell",
    project,
    file: evidence[0]?.file ?? "",
    ...question,
    evidence: await showQuotes(root, evidence),
  };
}

async function toScenario(
  root: string,
  project: string,
  { evidence, options, correctOption, ...question }: RunQuestion,
): Promise<Scenario> {
  // Models like to put the right option first.
  const order = options
    .map((_, index) => ({ index, key: Math.random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ index }) => index);
  return {
    id: randomUUID(),
    type: "run",
    project,
    file: evidence[0]?.file ?? "",
    ...question,
    options: order.map((index) => options[index] ?? ""),
    correctOption: order.indexOf(correctOption),
    evidence: await showQuotes(root, evidence),
  };
}

const showQuotes = (root: string, quotes: Quote[]) =>
  Promise.all(quotes.map((quote) => showQuote(root, quote)));

export async function showQuote(root: string, { file, text }: Quote) {
  const source = await readProjectFile(root, file);
  const place = locateQuote(source, text);
  if (typeof place === "string") throw new Error(`${file}: the quote ${place}.`);
  return { file, lines: renderQuote(source, place) };
}
