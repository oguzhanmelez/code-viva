import { drizzle } from "drizzle-orm/node-postgres";
import {
  bigint,
  date,
  doublePrecision,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import pg from "pg";
import { type Database, SETUP_SQL } from "../db/database.ts";

export const users = pgTable("users", {
  githubId: bigint("github_id", { mode: "number" }).primaryKey(),
  workspaceId: uuid("workspace_id").notNull(),
  login: text().notNull(),
});

export const sessions = pgTable("sessions", {
  /** Only a hash: a copy of the database lets nobody in. */
  tokenHash: text("token_hash").primaryKey(),
  githubId: bigint("github_id", { mode: "number" })
    .notNull()
    .references(() => users.githubId, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const projects = pgTable(
  "projects",
  {
    workspaceId: uuid("workspace_id").notNull(),
    id: text().notNull(),
    name: text().notNull(),
    source: text().notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.id] })],
);

/** One row for everything the AI was paid for, or may still be paid for. */
export const spending = pgTable("spending", {
  id: uuid().primaryKey(),
  /** A keyed hash, so that deleting an account does not hand out a new allowance. */
  person: text().notNull(),
  day: date().notNull(),
  /** Reading an explanation and writing a test cost money too, but do not use up an exam. */
  kind: text().$type<"exam" | "reading" | "test">().default("exam").notNull(),
  costUsd: doublePrecision("cost_usd").notNull(),
});

/** One row for every virtual machine that was opened for an exam. */
export const machineTime = pgTable("machine_time", {
  id: uuid().primaryKey(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  minutes: doublePrecision().notNull(),
});

/** Keep in step with the tables above. Safe to run on every start. */
export const LIVE_SETUP_SQL = [
  ...SETUP_SQL,
  `CREATE TABLE IF NOT EXISTS users (
    github_id bigint PRIMARY KEY,
    workspace_id uuid NOT NULL,
    login text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    github_id bigint NOT NULL REFERENCES users (github_id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS projects (
    workspace_id uuid NOT NULL,
    id text NOT NULL,
    name text NOT NULL,
    source text NOT NULL,
    used_at timestamptz NOT NULL,
    PRIMARY KEY (workspace_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS spending (
    id uuid PRIMARY KEY,
    person text NOT NULL,
    day date NOT NULL,
    cost_usd double precision NOT NULL
  )`,
  "ALTER TABLE spending ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'exam'",
  `CREATE TABLE IF NOT EXISTS machine_time (
    id uuid PRIMARY KEY,
    started_at timestamptz NOT NULL,
    minutes double precision NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS spending_day ON spending (day, person)",
];

export async function openLiveDatabase(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 15_000 });
  // An idle connection that the database closes must not take the server down.
  pool.on("error", (cause) => console.error(cause.message));
  for (const statement of LIVE_SETUP_SQL) await pool.query(statement);
  return { db: drizzle({ client: pool }) as Database, close: () => pool.end() };
}
