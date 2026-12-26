import { expect, test } from "vitest";
import { credit, gradeOf } from "../../src/exam/grade.ts";
import type { ExamView, SelfRating } from "../../src/exam/types.ts";

type Question = ExamView["questions"][number];

const guess = (correct: boolean) => ({ given: { correct } }) as Question;
const told = (selfRating: SelfRating | null, points: number, pointsSaid?: number) =>
  ({
    type: "tell",
    given: { selfRating, correct: selfRating === 3, pointsSaid },
    reveal: { points: Array(points).fill("x") },
  }) as unknown as Question;

test("a partly explained question earns the share of its points that was mentioned", () => {
  expect(credit(told(2, 3, 1))).toBeCloseTo(1 / 3);
  expect(credit(told(2, 4, 3))).toBe(0.75);
  expect(credit(told(3, 3, 3))).toBe(1);
  expect(credit(told(1, 3, 0))).toBe(0);
  // Judged before the points were counted, and not judged at all.
  expect(credit(told(2, 3))).toBe(0.5);
  expect(credit(told(null, 3))).toBe(0);
});

test("every question weighs the same in the grade", () => {
  expect(gradeOf([told(2, 2, 1), guess(false), guess(false)])).toBe(17);
  expect(gradeOf([told(3, 2, 2), guess(true), guess(true)])).toBe(100);
  expect(gradeOf([])).toBe(0);
});
