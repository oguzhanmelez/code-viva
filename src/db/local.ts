import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { type Database, SETUP_SQL } from "./database.ts";

/** A Postgres inside this process. Without a folder it lives in memory only. */
export async function openLocalDatabase(folder?: string): Promise<Database> {
  if (folder) mkdirSync(folder, { recursive: true });
  const client = new PGlite(folder);
  for (const statement of SETUP_SQL) await client.exec(statement);
  return drizzle({ client });
}
