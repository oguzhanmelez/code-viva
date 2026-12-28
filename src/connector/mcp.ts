import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { gradeOf } from "../exam/grade.ts";
import { say } from "../exam/language.ts";
import { ANSWERS, type Confidence, type ExamView, type SelfRating } from "../exam/types.ts";
import { examUrl, isPreparation, type LocalApi, pause } from "./client.ts";
import { VivaError } from "./errors.ts";
import { APP_NAME, baseUrl } from "./settings.ts";

const INSTRUCTIONS = `Code Viva (Kod Sözlüsü) gives the developer a short oral exam about code they are about to ship. The developer answers, never you: do not hint, do not guess for them, and do not look up the answer. Answers come from running the code in a sandbox. Speak the language the developer uses; show the questions as they are written.`;

/** Shorter than the time after which MCP clients commonly give up on a call. */
const WAIT_MS = 45_000;
const POLL_MS = 1_000;

/** Problems the developer can solve go back as a message; anything else is also logged. */
async function reply(work: () => Promise<unknown>) {
  const text = (value: string) => [{ type: "text" as const, text: value }];
  try {
    return { content: text(JSON.stringify(await work(), null, 2)) };
  } catch (cause) {
    if (!(cause instanceof VivaError)) console.error(cause);
    return { content: text((cause as Error).message), isError: true };
  }
}

function nextQuestion({ questions }: ExamView) {
  const index = questions.findIndex(({ given }) => !given);
  const question = questions[index];
  if (!question) {
    const predictions = questions.filter(({ type }) => type !== "tell");
    const told = questions.filter(({ type }) => type === "tell");
    const right = (some: typeof questions) => some.filter(({ given }) => given?.correct).length;
    return {
      status: "finished",
      grade: gradeOf(questions),
      correct: right(predictions),
      total: predictions.length,
      ...(told.length > 0 && { fully_explained: right(told), to_explain: told.length }),
      analysis: `${baseUrl()}/analysis`,
    };
  }
  const place = {
    status: "question",
    number: index + 1,
    total: questions.length,
    question_id: question.id,
    file: question.file,
    question: question.question,
  };
  if (question.type === "tell") return { ...place, answer_with: "the developer's own words" };
  if (question.type === "run") {
    return { ...place, options: question.options.map((label, at) => `${at + 1}. ${label}`) };
  }
  const signs = { same: " ", quoted: " ", removed: "-", added: "+" };
  return {
    ...place,
    edit: question.diff.map(({ kind, text }) => `${signs[kind]} ${text}`).join("\n"),
    choices: {
      caught: say("Bir test kırılır", "A test fails"),
      survived: say("Hiçbir test fark etmez", "No test notices"),
      hangs: say("Kod sonsuza dek döner", "The code runs forever"),
    },
  };
}

export function createMcpServer(api: LocalApi, waitMs = WAIT_MS): McpServer {
  const server = new McpServer(
    { name: APP_NAME, version: "0.1.0" },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    "start_viva",
    {
      title: say("Sözlü başlat", "Start a viva"),
      description:
        "Start an oral exam about code changes that were not pushed yet. Returns at once with a page address; the questions are prepared in the background, which takes a few minutes. When consent is needed, only the developer can give it, on that page.",
      inputSchema: z.object({
        folder: z.string().optional().describe("Project folder. Default: the current one"),
        base: z.string().optional().describe("Git revision to compare with. Default: last push"),
        paths: z.array(z.string()).optional().describe("Only these files or folders"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    ({ folder = process.cwd(), base, paths }) =>
      reply(async () => {
        const target = { folder, ...(base && { base }), ...(paths && { paths }) };
        const { id, files, stage, destination } = await api.prepare(target);
        return {
          exam_id: id,
          page: examUrl(id),
          files,
          ...(stage === "consent" && {
            consent: `The developer must first allow sending code to ${destination}. Ask them to open the page and decide there.`,
          }),
        };
      }),
  );

  server.registerTool(
    "next_question",
    {
      title: say("Sıradaki soru", "Next question"),
      description:
        "Get the next open question of an exam, or the result when all are answered. Waits up to 45 seconds while questions are being prepared; call it again if they are not ready.",
      inputSchema: z.object({ exam_id: z.string() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ exam_id }) =>
      reply(async () => {
        const deadline = Date.now() + waitMs;
        for (;;) {
          const exam = await api.exam(exam_id);
          if (!isPreparation(exam)) return nextQuestion(exam);
          const { stage, tried, error, detail } = exam;
          if (stage === "failed") throw new VivaError([error, detail].filter(Boolean).join("\n\n"));
          if (stage === "consent" || Date.now() >= deadline) {
            return { status: "preparing", stage, edits_tried: tried, page: examUrl(exam_id) };
          }
          await pause(POLL_MS);
        }
      }),
  );

  server.registerTool(
    "submit_answer",
    {
      title: say("Cevabı kilitle", "Lock the answer"),
      description:
        "Lock the developer's own answer and reveal what really happened. The first answer counts. Never call this with an answer the developer did not give.",
      inputSchema: z.object({
        exam_id: z.string(),
        question_id: z.string(),
        answer: z.enum(ANSWERS).optional().describe("Only for questions that come with choices"),
        option: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Number of the chosen option, only for questions that come with options"),
        confidence: z
          .number()
          .int()
          .min(1)
          .max(3)
          .describe("1: a guess, 2: I think so, 3: certain"),
        rationale: z
          .string()
          .max(2000)
          .optional()
          .describe("Their own words, unchanged. Required for questions without choices"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ exam_id, question_id, answer, option, confidence, rationale = "" }) =>
      reply(async () => {
        const input = {
          ...(answer && { answer }),
          ...(option && { option: option - 1 }),
          confidence: confidence as Confidence,
          rationale,
        };
        const { given, reveal } = await api.answer(exam_id, question_id, input);
        if (!("evidence" in reveal)) {
          // The test for a gap is asked for on the page, by the developer.
          const { testWriter: _testWriter, ...rest } = reveal;
          return { ...given, ...rest };
        }
        const evidence = reveal.evidence.map(({ file, lines }) => ({
          file,
          lines: lines.map(({ number, text }) => `${number}| ${text}`).join("\n"),
        }));
        if ("correctOption" in reveal) {
          const { correctOption, ...rest } = reveal;
          return { correct: given.correct, right_option: correctOption + 1, ...rest, evidence };
        }
        const next =
          "Show the answer with its evidence, ask which points they had mentioned, then call rate_explanation.";
        return { ...reveal, evidence, next };
      }),
  );

  server.registerTool(
    "rate_explanation",
    {
      title: say("Anlatımı değerlendir", "Judge the explanation"),
      description:
        "Record how many of the points the developer says they had mentioned. The developer judges, not you.",
      inputSchema: z.object({
        exam_id: z.string(),
        question_id: z.string(),
        mentioned: z.enum(["all", "some", "none"]),
        points_mentioned: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("How many of the points. Give it with 'some': the grade counts that share"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ exam_id, question_id, mentioned, points_mentioned }) =>
      reply(async () => {
        const ratings: Record<typeof mentioned, SelfRating> = { all: 3, some: 2, none: 1 };
        await api.rate(exam_id, question_id, ratings[mentioned], points_mentioned);
        return { saved: true };
      }),
  );

  server.registerTool(
    "get_weak_topics",
    {
      title: say("Zayıf konular", "Weak topics"),
      description:
        "How the developer did in earlier exams, weakest topic first, and how many questions are due again.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      reply(async () => {
        const { answers, topics, certainButWrong, reviews, untold } = await api.analysis();
        const share = ({ correct, total }: { correct: number; total: number }) => correct / total;
        return {
          answers,
          topics: topics
            .filter(({ total }) => total > 0)
            .sort((a, b) => share(a) - share(b))
            .map(({ topic, correct, total }) => ({ topic, correct, total })),
          certain_but_wrong: certainButWrong.length,
          could_not_explain: untold.map(({ question }) => question),
          due_reviews: reviews.due,
          page: `${baseUrl()}/analysis`,
        };
      }),
  );
  return server;
}
