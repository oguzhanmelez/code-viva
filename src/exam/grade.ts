import type { ExamView } from "./types.ts";

type Question = ExamView["questions"][number];

/**
 * How much of a question the developer knew, from 0 to 1. An explanation earns the share of its
 * points that were mentioned; every other kind of question is either right or wrong.
 */
export function credit({ type, given, reveal }: Question): number {
  if (!given) return 0;
  if (type !== "tell" || given.selfRating !== 2) return given.correct ? 1 : 0;
  const points = reveal && "points" in reveal ? reveal.points.length : 0;
  // Answers judged before the points were counted only say "partly".
  return given.pointsSaid && points > 0 ? given.pointsSaid / points : 0.5;
}

/** Out of 100. Every question weighs the same. */
export function gradeOf(questions: Question[]): number {
  if (questions.length === 0) return 0;
  const earned = questions.reduce((sum, question) => sum + credit(question), 0);
  return Math.round((100 * earned) / questions.length);
}
