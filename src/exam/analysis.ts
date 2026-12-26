import {
  ANSWERS,
  type Answer,
  ASPECTS,
  type Aspect,
  type Confidence,
  type SelfRating,
  TOPICS,
  type Topic,
} from "./types.ts";

export interface AnswerRecord {
  examId: string;
  questionId: string;
  project: string;
  file: string;
  topic: Topic;
  question: string;
  /** Only for "would a test notice?" questions. */
  answer?: Answer;
  outcome?: Answer;
  /** Only for questions answered in the developer's own words. */
  aspect?: Aspect;
  correct: boolean;
  confidence: Confidence;
  selfRating: number | null;
  provenGap: boolean;
  answeredAt: Date;
}

export interface Mark {
  correct: boolean;
  confidence: Confidence;
}

/** One graded answer, for drawing it. */
export interface Answered {
  examId: string;
  date: string;
  project: string;
  file: string;
  topic: Topic;
  question: string;
  correct: boolean;
  confidence: Confidence;
  answer?: Answer;
  outcome?: Answer;
}

interface Score {
  correct: number;
  total: number;
}

export interface Analysis {
  answers: number;
  exams: number;
  correct: number;
  /** The graded answers of the latest exams, oldest first. */
  log: Answered[];
  /** Oldest first. `average` pools the last three exams: five questions alone swing too much. */
  trend: (Score & {
    examId: string;
    date: string;
    project: string;
    average: number;
    marks: Mark[];
  })[];
  /** `recent` holds the latest answers, oldest first. */
  topics: (Score & { topic: Topic; recent: boolean[] })[];
  confidence: (Score & { confidence: Confidence })[];
  /** How often each answer was given for each real outcome. */
  matrix: { answer: Answer; outcome: Answer; count: number }[];
  files: { project: string; file: string; wrong: number; total: number }[];
  certainButWrong: { question: string; project: string; file: string; topic: Topic }[];
  gaps: { question: string; project: string; file: string }[];
  explained: Score;
  /** Questions answered in own words, judged by the developer. `recent` is oldest first. */
  told: { aspect: Aspect; total: number; full: number; recent: SelfRating[] }[];
  /** What the developer could not explain completely the last time it was asked. */
  untold: { question: string; project: string; file: string }[];
  reviews: { due: number; next: string | null; topics: Topic[]; dates: string[] };
}

const DAY = 86_400_000;
const AVERAGE_OVER = 3;
const RECENT = 10;
/** More columns than this are too thin to point at. */
const DRAWN_EXAMS = 24;
/** Days until a question returns after 1, 2, 3... correct answers in a row. */
const INTERVALS = [3, 7, 21, 60];

const score = (records: AnswerRecord[]): Score => ({
  correct: records.filter((record) => record.correct).length,
  total: records.length,
});

function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
}

const oldestFirst = (a: AnswerRecord, b: AnswerRecord) =>
  a.answeredAt.getTime() - b.answeredAt.getTime();

/** A wrong answer returns the next day, a correct one after a growing pause. */
export function reviewDates(records: AnswerRecord[]): { last: AnswerRecord; due: Date }[] {
  return groupBy([...records].sort(oldestFirst), (r) => `${r.project}/${r.questionId}`)
    .map((history) => {
      const last = history.at(-1) as AnswerRecord;
      const streak = history.length - 1 - history.findLastIndex((record) => !record.correct);
      // A lucky guess is not knowledge, so it does not earn a longer pause.
      const known = last.correct && last.confidence > 1;
      const days = known ? (INTERVALS[Math.min(streak, INTERVALS.length) - 1] ?? 1) : 1;
      return { last, due: new Date(last.answeredAt.getTime() + days * DAY) };
    })
    .sort((a, b) => a.due.getTime() - b.due.getTime());
}

export function analyse(records: AnswerRecord[], now = new Date()): Analysis {
  const all = [...records].sort(oldestFirst);
  // Only answers that running the code decides are graded.
  const sorted = all.filter((record) => record.aspect === undefined);
  const told = all.filter((record) => record.aspect !== undefined && record.selfRating !== null);
  const exams = groupBy(sorted, (record) => record.examId);
  const reviews = reviewDates(all);
  const due = reviews.filter((review) => review.due <= now);
  const latestOf = (some: AnswerRecord[]) =>
    groupBy(some, (r) => `${r.project}/${r.questionId}`).map(
      (history) => history.at(-1) as AnswerRecord,
    );
  const latest = latestOf(sorted);
  const place = ({ question, project, file }: AnswerRecord) => ({ question, project, file });
  const rated = all.filter((record) => record.selfRating !== null);

  return {
    answers: sorted.length,
    exams: exams.length,
    correct: score(sorted).correct,
    log: exams
      .slice(-DRAWN_EXAMS)
      .flat()
      .map((record) => ({
        examId: record.examId,
        date: record.answeredAt.toISOString(),
        project: record.project,
        file: record.file,
        topic: record.topic,
        question: record.question,
        correct: record.correct,
        confidence: record.confidence,
        ...(record.answer && { answer: record.answer }),
        ...(record.outcome && { outcome: record.outcome }),
      })),
    trend: exams.map((exam, index) => {
      const pooled = score(exams.slice(Math.max(0, index + 1 - AVERAGE_OVER), index + 1).flat());
      return {
        ...score(exam),
        examId: exam[0]?.examId ?? "",
        project: [...new Set(exam.map((record) => record.project))].join(", "),
        date: exam[0]?.answeredAt.toISOString() ?? "",
        average: Math.round((100 * pooled.correct) / pooled.total),
        marks: exam.map(({ correct, confidence }) => ({ correct, confidence })),
      };
    }),
    topics: TOPICS.map((topic) => {
      const own = sorted.filter((record) => record.topic === topic);
      return { topic, ...score(own), recent: own.slice(-RECENT).map((record) => record.correct) };
    }),
    confidence: ([1, 2, 3] as const).map((confidence) => ({
      confidence,
      ...score(sorted.filter((record) => record.confidence === confidence)),
    })),
    matrix: ANSWERS.flatMap((answer) =>
      ANSWERS.map((outcome) => ({
        answer,
        outcome,
        count: sorted.filter((r) => r.answer === answer && r.outcome === outcome).length,
      })),
    ),
    files: groupBy(sorted, (record) => `${record.project}/${record.file}`)
      .map((group) => ({
        project: group[0]?.project ?? "",
        file: group[0]?.file ?? "",
        wrong: group.length - score(group).correct,
        total: group.length,
      }))
      .filter((entry) => entry.wrong > 0)
      .sort((a, b) => b.wrong - a.wrong)
      .slice(0, 8),
    certainButWrong: latest
      .filter((record) => record.confidence === 3 && !record.correct)
      .map((record) => ({ ...place(record), topic: record.topic })),
    gaps: latest.filter((record) => record.provenGap).map(place),
    explained: {
      correct: rated.filter((record) => record.selfRating === 3).length,
      total: rated.length,
    },
    told: ASPECTS.flatMap((aspect) => {
      const own = told.filter((record) => record.aspect === aspect);
      if (own.length === 0) return [];
      const recent = own.slice(-RECENT).map((record) => record.selfRating as SelfRating);
      return { aspect, total: own.length, full: score(own).correct, recent };
    }),
    untold: latestOf(told)
      .filter((record) => !record.correct)
      .map(place),
    reviews: {
      due: due.length,
      next: due.length > 0 ? null : (reviews[0]?.due.toISOString() ?? null),
      topics: [...new Set(due.map((review) => review.last.topic))],
      dates: reviews.map((review) => review.due.toISOString()),
    },
  };
}
