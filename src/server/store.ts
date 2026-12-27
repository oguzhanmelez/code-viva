import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { answers, type Database, exams, type StoredAnswer } from "../db/database.ts";
import { type AnswerRecord, reviewDates } from "../exam/analysis.ts";
import {
  ANSWERS,
  type Answer,
  type Confidence,
  type ExamDetails,
  type ExamQuestion,
  type ExamView,
  type GivenAnswer,
  type GivenScenario,
  type GivenTelling,
  type MissingTest,
  type PointMark,
  type Prediction,
  type ProjectRecord,
  type PublicQuestion,
  type Reveal,
  type ScenarioReveal,
  type SelfRating,
  type Telling,
  type TellingReveal,
} from "../exam/types.ts";

type Exam = typeof exams.$inferSelect;
type AnswerRow = typeof answers.$inferSelect;

export async function createExam(
  db: Database,
  exam: Pick<Exam, "workspaceId" | "kind" | "title" | "questions"> & {
    id?: string;
    details?: ExamDetails;
  },
): Promise<string> {
  const id = exam.id ?? randomUUID();
  await db.insert(exams).values({ ...exam, id });
  return id;
}

/** Every read goes through the workspace, so nobody can open someone else's exam. */
async function findExam(db: Database, workspaceId: string, id: string): Promise<Exam | undefined> {
  const mine = and(eq(exams.id, id), eq(exams.workspaceId, workspaceId));
  return (await db.select().from(exams).where(mine))[0];
}

export async function viewExam(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<ExamView | undefined> {
  const exam = await findExam(db, workspaceId, id);
  if (!exam) return undefined;
  const given = await db.select().from(answers).where(eq(answers.examId, id));
  const view = <T extends ExamQuestion>(question: T) => {
    const row = given.find((candidate) => candidate.questionId === question.id);
    const { open, reveal } = split(question);
    return row ? { ...open, given: toGiven(row), reveal } : open;
  };
  const { brief, ...details } = exam.details;
  // The sheet holds the answers, so it opens when the last one is locked.
  const finished = given.length >= exam.questions.length;
  return {
    id,
    title: exam.title,
    kind: exam.kind,
    details: { ...details, ...(finished && brief && { brief }) },
    hasBrief: brief !== undefined,
    // The parts of one question always belong to the same kind.
    questions: exam.questions.map(view) as ExamView["questions"],
  };
}

/** Lists the open fields by name: a field added later stays secret by default. */
function split(question: ExamQuestion): { open: PublicQuestion; reveal: AnyReveal } {
  const { id, project, topic, file, explanation } = question;
  const shared = { id, project, topic, file, question: question.question };
  if (question.type === "tell") {
    const { type, aspect, reader, points, evidence, check } = question;
    return {
      open: { ...shared, type, aspect, ...(reader && { reader }) },
      reveal: { explanation, points, evidence, ...(check && { check }) },
    };
  }
  if (question.type === "run") {
    const { type, options, correctOption, program, output, evidence } = question;
    return {
      open: { ...shared, type, options },
      reveal: { correctOption, program, output, explanation, evidence },
    };
  }
  const { diff, outcome, failingTests, proof, edit, origin } = question;
  return {
    open: { ...shared, diff },
    reveal: {
      outcome,
      failingTests,
      explanation,
      ...(proof && { proof }),
      ...(proof && edit && origin && { testWriter: origin.writer }),
    },
  };
}

const toGiven = (row: AnswerRow): AnyGiven => ({
  ...(isOutcome(row.answer)
    ? { answer: row.answer }
    : row.answer !== "told" && { option: Number(row.answer) }),
  confidence: row.confidence as Confidence,
  correct: row.correct,
  rationale: row.rationale,
  selfRating: row.selfRating as SelfRating | null,
  ...(row.pointsSaid !== null && { pointsSaid: row.pointsSaid }),
});

const isOutcome = (answer: StoredAnswer): answer is Answer =>
  (ANSWERS as readonly string[]).includes(answer);

type AnyGiven = GivenAnswer | GivenTelling | GivenScenario;
type AnyReveal = Reveal | TellingReveal | ScenarioReveal;
export interface AnswerResult {
  given: AnyGiven;
  reveal: AnyReveal;
}

export interface AnswerInput {
  answer?: Answer | undefined;
  /** The position of the chosen option, for "run" questions. */
  option?: number | undefined;
  confidence: Confidence;
  rationale: string;
}

/** Returns "incomplete" when the answer does not fit the kind of question. */
export async function answerQuestion(
  db: Database,
  workspaceId: string,
  examId: string,
  questionId: string,
  input: AnswerInput,
): Promise<AnswerResult | "incomplete" | undefined> {
  const exam = await findExam(db, workspaceId, examId);
  const question = exam?.questions.find((candidate) => candidate.id === questionId);
  if (!question) return undefined;
  const { confidence, rationale } = input;
  let row: { answer: StoredAnswer; correct: boolean };
  if (question.type === "tell") {
    if (!rationale) return "incomplete";
    // Not correct until the developer has compared their words with the answer.
    row = { answer: "told", correct: false };
  } else if (question.type === "run") {
    const { option = -1 } = input;
    if (question.options[option] === undefined) return "incomplete";
    row = { answer: `${option}`, correct: option === question.correctOption };
  } else {
    if (!input.answer) return "incomplete";
    row = { answer: input.answer, correct: input.answer === question.outcome };
  }
  // The first answer counts; sending another one after the reveal changes nothing.
  await db
    .insert(answers)
    .values({ examId, questionId, confidence, rationale, ...row })
    .onConflictDoNothing();
  const [saved] = await db.select().from(answers).where(answerKey(examId, questionId));
  return saved && { given: toGiven(saved), reveal: split(question).reveal };
}

const answerKey = (examId: string, questionId: string) =>
  and(eq(answers.examId, examId), eq(answers.questionId, questionId));

export async function rateExplanation(
  db: Database,
  workspaceId: string,
  examId: string,
  questionId: string,
  selfRating: SelfRating,
  pointsSaid?: number,
): Promise<boolean> {
  const exam = await findExam(db, workspaceId, examId);
  const question = exam?.questions.find((candidate) => candidate.id === questionId);
  if (!question) return false;
  const told = question.type === "tell" && {
    correct: selfRating === 3,
    // More points than the answer has would lift the grade above full marks.
    pointsSaid: pointsSaid === undefined ? null : Math.min(pointsSaid, question.points.length),
  };
  const updated = await db
    .update(answers)
    .set({ selfRating, ...told })
    .where(answerKey(examId, questionId))
    .returning({ id: answers.questionId });
  return updated.length > 0;
}

/** An explanation the developer has already locked, with what the AI suggested about it. */
export async function findExplanation(
  db: Database,
  workspaceId: string,
  examId: string,
  questionId: string,
): Promise<{ question: Telling; words: string; rated: boolean; marks?: PointMark[] } | undefined> {
  const exam = await findExam(db, workspaceId, examId);
  const question = exam?.questions.find((candidate) => candidate.id === questionId);
  if (question?.type !== "tell") return undefined;
  const [row] = await db.select().from(answers).where(answerKey(examId, questionId));
  if (!row) return undefined;
  const { rationale: words, selfRating, marks } = row;
  return { question, words, rated: selfRating !== null, ...(marks && { marks }) };
}

export async function saveMarks(
  db: Database,
  examId: string,
  questionId: string,
  marks: PointMark[],
): Promise<void> {
  await db.update(answers).set({ marks }).where(answerKey(examId, questionId));
}

/** A gap in the tests that the developer has already seen, with the test written for it. */
export async function findGap(
  db: Database,
  workspaceId: string,
  examId: string,
  questionId: string,
): Promise<{ question: Prediction; test?: MissingTest } | undefined> {
  const exam = await findExam(db, workspaceId, examId);
  const question = exam?.questions.find((candidate) => candidate.id === questionId);
  if (!question || question.type !== undefined || !question.origin) return undefined;
  const [row] = await db.select().from(answers).where(answerKey(examId, questionId));
  return row && { question, ...(row.test && { test: row.test }) };
}

export async function saveTest(
  db: Database,
  examId: string,
  questionId: string,
  test: MissingTest,
): Promise<void> {
  await db.update(answers).set({ test }).where(answerKey(examId, questionId));
}

async function listAnswers(db: Database, workspaceId: string) {
  const rows = await db
    .select()
    .from(answers)
    .innerJoin(exams, eq(answers.examId, exams.id))
    .where(eq(exams.workspaceId, workspaceId))
    .orderBy(desc(answers.answeredAt))
    .limit(2_000);
  return rows.flatMap((row) => {
    const question = row.exams.questions.find(({ id }) => id === row.answers.questionId);
    return question ? [{ row: row.answers, question }] : [];
  });
}

export async function listRecords(db: Database, workspaceId: string): Promise<AnswerRecord[]> {
  return (await listAnswers(db, workspaceId)).map(({ row, question }) => ({
    examId: row.examId,
    questionId: row.questionId,
    project: question.project,
    file: question.file,
    topic: question.topic,
    question: question.question,
    ...(question.type === undefined &&
      isOutcome(row.answer) && { answer: row.answer, outcome: question.outcome }),
    ...(question.type === "tell" && { aspect: question.aspect }),
    correct: row.correct,
    confidence: row.confidence as Confidence,
    selfRating: row.selfRating,
    provenGap: question.type === undefined && question.proof !== undefined,
    answeredAt: row.answeredAt,
  }));
}

/** Everything the exams about one project left behind: the sheet people look things up in. */
export async function readProjectRecord(
  db: Database,
  workspaceId: string,
  projectId: string,
): Promise<ProjectRecord> {
  const own = and(
    eq(exams.workspaceId, workspaceId),
    sql`${exams.details}->>'projectId' = ${projectId}`,
  );
  const rows = await db.select().from(exams).where(own).orderBy(desc(exams.createdAt)).limit(200);
  const ids = rows.map(({ id }) => id);
  const given = ids.length
    ? await db.select().from(answers).where(inArray(answers.examId, ids))
    : [];
  const record: ProjectRecord = { exams: [], sheets: [], unclear: [], gaps: [] };
  const seen = new Set<string>();
  for (const { id, title, questions, details, createdAt } of rows) {
    const change = details.change ?? title;
    const date = createdAt.toISOString();
    const mine = given.filter((row) => row.examId === id);
    const answered = questions.length <= mine.length;
    record.exams.push({
      id,
      change,
      date,
      questions: questions.length,
      answered: mine.length,
      known: mine.filter(({ correct }) => correct).length,
    });
    if (answered && details.brief) {
      record.sheets.push({ examId: id, change, date, entries: details.brief });
    }
    for (const question of questions) {
      const row = mine.find(({ questionId }) => questionId === question.id);
      if (!row) continue; // Nothing about an open question may show up here.
      // Newest exam first: what was not known once may be known by now.
      const known = `${question.file}:${question.question}`;
      if (seen.has(known)) continue;
      seen.add(known);
      const place = { examId: id, question: question.question, file: question.file };
      if (!row.correct) record.unclear.push({ ...place, explanation: question.explanation });
      if (question.type === undefined && question.proof) record.gaps.push(place);
    }
  }
  return record;
}

/** Questions that are due again, weakest topics first. */
export async function dueQuestions(
  db: Database,
  workspaceId: string,
  limit: number,
  now = new Date(),
): Promise<ExamQuestion[]> {
  const records = await listRecords(db, workspaceId);
  const errorRate = (topic: string) => {
    const own = records.filter((record) => record.topic === topic);
    return own.filter((record) => !record.correct).length / own.length;
  };
  const due = reviewDates(records)
    .filter((review) => review.due <= now)
    .sort((a, b) => errorRate(b.last.topic) - errorRate(a.last.topic))
    .slice(0, limit);
  const known = (await listAnswers(db, workspaceId)).map(({ question }) => question);
  return due.flatMap(({ last }) => {
    const question = known.find((q) => q.id === last.questionId && q.project === last.project);
    return question ? [question] : [];
  });
}

export async function deleteWorkspace(db: Database, workspaceId: string): Promise<void> {
  await db.delete(exams).where(eq(exams.workspaceId, workspaceId));
}
