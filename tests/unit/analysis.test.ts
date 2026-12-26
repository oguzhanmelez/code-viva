import { expect, test } from "vitest";
import { renderMutation } from "../../src/core/diff-view.ts";
import { type AnswerRecord, analyse, reviewDates } from "../../src/exam/analysis.ts";
import { sampleRecords } from "../../src/exam/sample.ts";

const day = (n: number) => new Date(Date.UTC(2026, 0, n));
const record = (fields: Partial<AnswerRecord>): AnswerRecord => ({
  examId: "e1",
  questionId: "q1",
  project: "p",
  file: "a.js",
  topic: "state",
  question: "?",
  answer: "caught",
  outcome: "caught",
  correct: true,
  confidence: 3,
  selfRating: null,
  provenGap: false,
  answeredAt: day(1),
  ...fields,
});
const wrong = { answer: "survived", correct: false } as const;
const dueDay = (...records: AnswerRecord[]) => reviewDates(records)[0]?.due;

test("spaces reviews out while answers stay correct", () => {
  expect(dueDay(record({}))).toEqual(day(4));
  expect(dueDay(record({}), record({ answeredAt: day(4) }))).toEqual(day(11));
  expect(dueDay(record({}), record({ ...wrong, answeredAt: day(4) }))).toEqual(day(5));
  expect(dueDay(record({ ...wrong }), record({ answeredAt: day(2) }))).toEqual(day(5));
  expect(dueDay(record({ confidence: 1 }))).toEqual(day(2)); // A lucky guess.
});

test("summarises answers", () => {
  const result = analyse(
    [
      record({ examId: "e2", answeredAt: day(3), provenGap: true, outcome: "survived", ...wrong }),
      record({ ...wrong, questionId: "q2", outcome: "caught", selfRating: 3 }),
      record({}),
    ],
    day(3),
  );
  expect(result).toMatchObject({ answers: 3, exams: 2, correct: 1 });
  expect(result.trend.map((e) => [e.examId, e.correct, e.total, e.average])).toEqual([
    ["e1", 1, 2, 50],
    ["e2", 0, 1, 33],
  ]);
  expect(result.topics.find(({ topic }) => topic === "state")?.recent).toEqual([
    false,
    true,
    false,
  ]);
  expect(result.files).toEqual([{ project: "p", file: "a.js", wrong: 2, total: 3 }]);
  expect(result.certainButWrong).toHaveLength(2);
  expect(result.gaps).toHaveLength(1);
  expect(result.explained).toEqual({ correct: 1, total: 1 });
  expect(result.reviews).toMatchObject({ due: 1, next: null, topics: ["state"] });
  expect(result.reviews.dates).toHaveLength(2);
});

test("handles an empty history", () => {
  expect(analyse([])).toMatchObject({ answers: 0, trend: [], reviews: { due: 0, next: null } });
});

test("marks only the lines that really changed", () => {
  const source = "a\nb\nif (x) {\n  y\n}\nc\n";
  const edit = { find: "if (x) {\n  y\n}", replace: "if (x) {\n  z\n}" };
  expect(renderMutation(source, edit, 1)).toEqual([
    { kind: "same", number: 3, text: "if (x) {" },
    { kind: "removed", number: 4, text: "  y" },
    { kind: "added", text: "  z" },
    { kind: "same", number: 5, text: "}" },
  ]);
});

test("sample history is consistent with itself", () => {
  const records = sampleRecords();
  const [told, predictions] = [true, false].map((tell) =>
    records.filter(({ aspect }) => (aspect !== undefined) === tell),
  );
  expect(predictions?.every((r) => r.correct === (r.answer === r.outcome))).toBe(true);
  expect(told?.every((r) => r.correct === (r.selfRating === 3))).toBe(true);
  expect(records.every((r) => !r.provenGap || r.outcome === "survived")).toBe(true);
});
