import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { LocalApi } from "../../src/connector/client.ts";
import { createMcpServer } from "../../src/connector/mcp.ts";
import { analyse } from "../../src/exam/analysis.ts";
import { sampleRecords } from "../../src/exam/sample.ts";
import type {
  ExamView,
  GivenAnswer,
  PredictionView,
  Preparation,
  ScenarioView,
  TellingView,
} from "../../src/exam/types.ts";
import { exampleQuestions } from "../../src/server/examples.ts";

const [question] = exampleQuestions("quick-lru") ?? [];
if (!question || question.type !== undefined) throw new Error("No example question.");
const { outcome, failingTests, explanation, proof: _proof, ...open } = question;

const tellReveal = {
  explanation: "Dosya parçalara bölünür.",
  points: ["Parça boyutu 5 MB"],
  evidence: [{ file: "upload.ts", lines: [{ kind: "quoted" as const, number: 7, text: "x" }] }],
};
const ratings: unknown[] = [];
const shared = { id: "e1", title: "cart", kind: "own" as const, details: {}, hasBrief: false };

let exam: ExamView | Preparation;
const waiting: Preparation = {
  id: "e1",
  project: "cart",
  files: ["cart.js"],
  destination: "OpenRouter (model)",
  stage: "consent",
  tried: 0,
};
const api: LocalApi = {
  prepare: async () => waiting,
  exam: async () => exam,
  answer: async (_id, _question, input) => {
    if (input.option !== undefined) {
      const { option, confidence, rationale } = input;
      const given = { option, confidence, rationale, correct: option === 1, selfRating: null };
      const { explanation: text, evidence } = tellReveal;
      const ran = { correctOption: 1, program: "x", output: "RangeError" };
      return { given, reveal: { ...ran, explanation: text, evidence } };
    }
    if (!input.answer) {
      const telling = (exam as ExamView).questions[0] as TellingView;
      const given = { ...input, correct: false, selfRating: null };
      exam = { ...(exam as ExamView), questions: [{ ...telling, given }] };
      return { given, reveal: tellReveal };
    }
    const correct = input.answer === outcome;
    const given: GivenAnswer = { ...input, answer: input.answer, correct, selfRating: null };
    exam = {
      ...shared,
      questions: [{ ...(open as PredictionView), given }],
    };
    return { given, reveal: { outcome, failingTests, explanation } };
  },
  rate: async (_id, _question, ...rating) => {
    ratings.push(rating);
  },
  analysis: async () => analyse(sampleRecords()),
};

let client: Client;
let handler: ReturnType<typeof createMcpHandler>;
beforeEach(async () => {
  exam = { ...shared, questions: [open] };
  handler = createMcpHandler(() => createMcpServer(api, 0));
  client = new Client({ name: "test", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://test.local/mcp"), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    }),
  );
});
afterEach(async () => {
  await client.close();
  await handler.close();
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const { content, isError } = await client.callTool({ name, arguments: args });
  const [first] = content as { text: string }[];
  return { isError, text: first?.text ?? "" };
}

test("offers the documented tools", async () => {
  const { tools } = await client.listTools();
  expect(tools.map(({ name }) => name).sort()).toEqual([
    "get_weak_topics",
    "next_question",
    "rate_explanation",
    "start_viva",
    "submit_answer",
  ]);
});

test("tells the agent that only the developer can give consent", async () => {
  expect((await call("start_viva")).text).toContain("Ask them to open the page");
});

test("hides the outcome until the developer's answer is locked", async () => {
  const before = await call("next_question", { exam_id: "e1" });
  expect(before.text).toContain(open.id);
  expect(before.text).not.toContain(explanation.slice(0, 30));
  expect(before.text).not.toContain("outcome");

  const input = { exam_id: "e1", question_id: open.id, answer: outcome, confidence: 3 };
  expect(JSON.parse((await call("submit_answer", input)).text)).toMatchObject({
    correct: true,
    outcome,
    explanation,
  });
  expect(JSON.parse((await call("next_question", { exam_id: "e1" })).text)).toMatchObject({
    status: "finished",
    grade: 100,
    correct: 1,
    total: 1,
  });
});

test("lets the developer tell and judge an answer in their own words", async () => {
  const telling = { ...open, type: "tell" as const, aspect: "how" as const, diff: undefined };
  exam = { ...shared, questions: [telling as TellingView] };
  const before = JSON.parse((await call("next_question", { exam_id: "e1" })).text);
  expect(before).toMatchObject({ status: "question", answer_with: "the developer's own words" });
  expect(before).not.toHaveProperty("choices");

  const input = { exam_id: "e1", question_id: open.id, confidence: 2, rationale: "parça parça" };
  const after = JSON.parse((await call("submit_answer", input)).text);
  expect(after).toMatchObject({ points: tellReveal.points, evidence: [{ lines: "7| x" }] });
  const place = { exam_id: "e1", question_id: open.id };
  await call("rate_explanation", { ...place, mentioned: "some", points_mentioned: 1 });
  expect(ratings).toEqual([[2, 1]]);
});

test("numbers the options of a question from one, as people do", async () => {
  const asked = {
    ...open,
    type: "run" as const,
    diff: undefined,
    options: ["Kabul edilir", "Reddedilir", "Yarım kalır"],
  };
  exam = { ...shared, questions: [asked as ScenarioView] };
  const before = JSON.parse((await call("next_question", { exam_id: "e1" })).text);
  expect(before.options[0]).toBe("1. Kabul edilir");

  const input = { exam_id: "e1", question_id: open.id, option: 2, confidence: 2 };
  const after = JSON.parse((await call("submit_answer", input)).text);
  expect(after).toMatchObject({ correct: true, right_option: 2, output: "RangeError" });
});

test("reports preparation, failures and invalid input", async () => {
  exam = { ...waiting, stage: "questions", tried: 4 };
  expect((await call("next_question", { exam_id: "e1" })).text).toContain('"edits_tried": 4');
  exam = { ...waiting, stage: "failed", error: "Docker çalışmıyor." };
  expect(await call("next_question", { exam_id: "e1" })).toMatchObject({
    isError: true,
    text: "Docker çalışmıyor.",
  });
  const input = { exam_id: "e1", question_id: "q", answer: "maybe", confidence: 9 };
  expect((await call("submit_answer", input)).isError).toBe(true);
});

test("lists the weakest topic first", async () => {
  const { topics } = JSON.parse((await call("get_weak_topics")).text) as {
    topics: { correct: number; total: number }[];
  };
  const shares = topics.map(({ correct, total }) => correct / total);
  expect(shares).toEqual([...shares].sort((a, b) => a - b));
});
