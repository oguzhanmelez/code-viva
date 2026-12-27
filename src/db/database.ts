import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  Answer,
  ExamDetails,
  ExamKind,
  ExamQuestion,
  MissingTest,
  PointMark,
} from "../exam/types.ts";

export const exams = pgTable(
  "exams",
  {
    id: uuid().primaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    kind: text().$type<ExamKind>().notNull(),
    title: text().notNull(),
    /** A copy, so an exam stays the same when its source changes. */
    questions: jsonb().$type<ExamQuestion[]>().notNull(),
    details: jsonb().$type<ExamDetails>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("exams_workspace").on(table.workspaceId)],
);

export type StoredAnswer = Answer | "told" | `${number}`;

export const answers = pgTable(
  "answers",
  {
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: text("question_id").notNull(),
    /** "told" for the developer's own words, a number for the chosen option of a "run" question. */
    answer: text().$type<StoredAnswer>().notNull(),
    confidence: integer().notNull(),
    correct: boolean().notNull(),
    rationale: text().notNull(),
    selfRating: integer("self_rating"),
    pointsSaid: integer("points_said"),
    /** What the AI suggested, kept so that it is asked only once. */
    marks: jsonb().$type<PointMark[]>(),
    /** The test the AI wrote for this gap, if the developer asked for one. */
    test: jsonb().$type<MissingTest>(),
    answeredAt: timestamp("answered_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.examId, table.questionId] })],
);

/** Keep in step with the tables above. Safe to run on every start. */
export const SETUP_SQL = [
  `CREATE TABLE IF NOT EXISTS exams (
    id uuid PRIMARY KEY,
    workspace_id uuid NOT NULL,
    kind text NOT NULL,
    title text NOT NULL,
    questions jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  "ALTER TABLE exams ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'",
  "CREATE INDEX IF NOT EXISTS exams_workspace ON exams (workspace_id)",
  `CREATE TABLE IF NOT EXISTS answers (
    exam_id uuid NOT NULL REFERENCES exams (id) ON DELETE CASCADE,
    question_id text NOT NULL,
    answer text NOT NULL,
    confidence integer NOT NULL,
    correct boolean NOT NULL,
    rationale text NOT NULL,
    self_rating integer,
    answered_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (exam_id, question_id)
  )`,
  "ALTER TABLE answers ADD COLUMN IF NOT EXISTS marks jsonb",
  "ALTER TABLE answers ADD COLUMN IF NOT EXISTS points_said integer",
  "ALTER TABLE answers ADD COLUMN IF NOT EXISTS test jsonb",
];

/** PGlite on a laptop and Neon in the cloud both satisfy this. */
export type Database = PgDatabase<PgQueryResultHKT>;
