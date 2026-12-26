import { tool } from "ai";
import { z } from "zod";
import type { Change } from "../core/change.ts";
import type { Quote } from "../core/evidence.ts";
import type { Language } from "../exam/language.ts";
import { ASPECTS, type Aspect, TOPICS, type Topic } from "../exam/types.ts";
import type { Check } from "./check-tool.ts";
import { choiceProblems, evidenceProblems, numberProblems } from "./gate.ts";
import { asksAboutListing, describeListings, type Listing } from "./listing.ts";

/** A question the developer answers in their own words, with the code that settles it. */
export interface TellQuestion {
  topic: Topic;
  aspect: Aspect;
  question: string;
  explanation: string;
  points: string[];
  evidence: Quote[];
  check?: { program: string; output: string };
}

/** "What happens if...?" The option that the real output matches is the right one. */
export interface RunQuestion {
  topic: Topic;
  question: string;
  options: string[];
  correctOption: number;
  explanation: string;
  evidence: Quote[];
  program: string;
  output: string;
}

/** One thing people ask about this work, answered from the code. */
export interface BriefEntry {
  aspect: Aspect;
  question: string;
  answer: string;
  evidence: Quote[];
}

interface Options {
  root: string;
  change: Change;
  checks: Check[];
  language: Language;
  tellCount: number;
  runCount: number;
  /** Where records are listed. When given, one question must ask how they are fetched. */
  listings: Listing[];
  /** True when no steps are left for improvements. */
  lastChance: () => boolean;
  onRejected: (problems: string[]) => void;
}

const evidence = z.array(z.object({ file: z.string(), text: z.string() }));
const MIN_BRIEF = 3;
const MAX_BRIEF = 8;
const OPTIONS_PER_QUESTION = 3;
/** At least half of the explanations are about how the product was built. */
export const choicesAmong = (tells: number) => Math.ceil(tells / 2);
export const plain = (text: string) => text.replace(/\s+/g, " ").trim();
const tooShort = (question: string, answer: string) =>
  question.trim().length < 15 || answer.trim().length < 40
    ? ["question or answer is too short."]
    : [];

/** Tools for questions about how the code works. The model proposes; the checks here decide. */
export function createTellTools(options: Options) {
  const { root, change, checks, language, tellCount, runCount, listings, lastChance, onRejected } =
    options;
  let tells: TellQuestion[] = [];
  let runs: RunQuestion[] = [];
  let brief: BriefEntry[] = [];

  /** Accepts a set when all of it is proven; at the end a smaller proven set beats none. */
  async function judge<Draft, Good>(
    drafts: Draft[],
    examine: (draft: Draft) => Promise<{ found: string[]; good?: Good }>,
    setProblems: string[],
    accept: (good: Good[]) => void,
  ) {
    const problems = [...setProblems];
    const proven: Good[] = [];
    for (const [index, draft] of drafts.entries()) {
      const { found, good } = await examine(draft);
      problems.push(...found.map((problem) => `Question ${index + 1}: ${problem}`));
      if (found.length === 0 && good) proven.push(good);
    }
    if (problems.length > 0 && !(lastChance() && proven.length > 0)) {
      onRejected(problems);
      return { accepted: false, problems };
    }
    accept(proven);
    return { accepted: true };
  }

  const tools = {
    submit_tell_questions: tool({
      description: "Hand in the questions that the developer answers in their own words.",
      inputSchema: z.object({
        questions: z.array(
          z.object({
            topic: z.enum(TOPICS),
            aspect: z.enum(ASPECTS),
            question: z.string(),
            explanation: z.string().describe("The full answer"),
            points: z.array(z.string()).describe("Facts a complete answer mentions"),
            evidence,
            check: z.string().optional().describe("Id returned by check_claim"),
          }),
        ),
      }),
      execute: ({ questions }) =>
        judge(
          questions,
          async ({ check: checkId, ...question }) => {
            const found = await evidenceProblems(root, change, question.evidence);
            const check = checks.find(({ id }) => id === checkId);
            if (checkId && !check?.result.ok) found.push(`${checkId} did not show anything.`);
            found.push(...tooShort(question.question, question.explanation));
            if (question.aspect === "choice")
              found.push(...choiceProblems(question.question, language));
            if (question.points.length < 2 || question.points.length > 4) {
              found.push("give two to four points.");
            }
            const shown = question.evidence.map(({ text }) => text);
            if (check) shown.push(check.content, check.result.output);
            found.push(...numberProblems([question.explanation, ...question.points], shown));
            const ran = check && { program: check.content, output: check.result.output };
            return { found, good: { ...question, ...(ran && { check: ran }) } };
          },
          [
            ...(questions.length === tellCount
              ? []
              : [`Submit exactly ${tellCount} tell questions.`]),
            ...(questions.filter(({ aspect }) => aspect === "choice").length >=
            choicesAmong(tellCount)
              ? []
              : [`At least ${choicesAmong(tellCount)} must have the aspect "choice".`]),
            ...(listings.length === 0 ||
            questions.some((question) => asksAboutListing(listings, question))
              ? []
              : [
                  `One "choice" question must ask how the records are fetched: page by page, or all at once? Quote the line that decides it: ${describeListings(listings)}`,
                ]),
          ],
          (good: TellQuestion[]) => {
            // How the main list is fetched comes before the finer choices.
            const first = (tell: TellQuestion) => (asksAboutListing(listings, tell) ? 0 : 1);
            tells = good.toSorted((a, b) => first(a) - first(b)).slice(0, tellCount);
          },
        ),
    }),

    submit_run_questions: tool({
      description:
        "Hand in 'what happens if' questions. Each belongs to a program you already ran with check_claim; its real output decides which option is right.",
      inputSchema: z.object({
        questions: z.array(
          z.object({
            check: z.string().describe("Id returned by check_claim"),
            topic: z.enum(TOPICS),
            question: z.string(),
            options: z.array(
              z.object({
                label: z.string().describe("What the developer reads"),
                output: z.string().describe("What the program would print if this were true"),
              }),
            ),
            explanation: z.string(),
            evidence,
          }),
        ),
      }),
      execute: ({ questions }) =>
        judge(
          questions,
          async ({ check: checkId, options: choices, ...question }) => {
            const found = await evidenceProblems(root, change, question.evidence);
            found.push(...tooShort(question.question, question.explanation));
            const check = checks.find(({ id }) => id === checkId);
            if (!check?.result.ok)
              return { found: [...found, `${checkId} did not show anything.`] };
            const { output } = check.result;
            const distinct = (values: string[]) => new Set(values.map(plain)).size;
            if (
              choices.length !== OPTIONS_PER_QUESTION ||
              distinct(choices.map(({ label }) => label)) !== choices.length ||
              distinct(choices.map((choice) => choice.output)) !== choices.length
            ) {
              found.push(`give ${OPTIONS_PER_QUESTION} options with different labels and outputs.`);
            }
            const correctOption = choices.findIndex(
              (choice) => plain(choice.output) === plain(output),
            );
            const right = choices[correctOption];
            if (!right) found.push(`no option has the real output of ${checkId}.`);
            else if (question.question.includes(right.label)) {
              found.push("the question gives the answer away.");
            }
            const shown = question.evidence.map(({ text }) => text);
            shown.push(check.content, output, question.question);
            found.push(...numberProblems([question.explanation, right?.label ?? ""], shown));
            const labels = choices.map(({ label }) => label);
            return {
              found,
              good: { ...question, options: labels, correctOption, program: check.content, output },
            };
          },
          [
            ...(questions.length === runCount ? [] : [`Submit exactly ${runCount} run questions.`]),
            ...(new Set(questions.map(({ check }) => check)).size === questions.length
              ? []
              : ["Use a different program for every run question."]),
          ],
          (good: RunQuestion[]) => {
            runs = good.slice(0, runCount);
          },
        ),
    }),

    submit_brief: tool({
      description: "Hand in the reference sheet: what people may ask about this work, answered.",
      inputSchema: z.object({
        entries: z.array(
          z.object({
            aspect: z.enum(ASPECTS),
            question: z.string(),
            answer: z.string(),
            evidence,
          }),
        ),
      }),
      execute: ({ entries }) =>
        judge(
          entries,
          async (entry) => {
            const found = await evidenceProblems(root, change, entry.evidence);
            found.push(...tooShort(entry.question, entry.answer));
            const shown = entry.evidence.map(({ text }) => text);
            // What was executed is as good a source as a quoted line.
            for (const { content, result } of checks) {
              if (result.ok) shown.push(content, result.output);
            }
            found.push(...numberProblems([entry.answer], shown));
            return { found, good: entry };
          },
          entries.length >= MIN_BRIEF && entries.length <= MAX_BRIEF
            ? []
            : [`Give ${MIN_BRIEF} to ${MAX_BRIEF} entries.`],
          (good: BriefEntry[]) => {
            brief = good;
          },
        ),
    }),
  };
  return { tools, tells: () => tells, runs: () => runs, brief: () => brief };
}
