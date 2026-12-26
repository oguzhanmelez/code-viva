import { randomUUID } from "node:crypto";
import { eq, gt, sql } from "drizzle-orm";
import { LIFETIME_MS, type OpenMachine, VCPUS } from "../core/vercel-sandbox.ts";
import type { Database } from "../db/database.ts";
import { machineTime } from "./tables.ts";

const LOCK = 4_602;
const WINDOW_MS = 30 * 86_400_000;
/** The most one machine can use before Vercel ends it. */
const MOST_MINUTES = (LIFETIME_MS / 60_000) * VCPUS;

/**
 * Keeps the machines well below the free allowance of the account, because other sites may
 * depend on it. Above the limit no machine opens, and exams come from reading the code.
 */
export function limitMachineTime(db: Database, open: OpenMachine, limitMinutes: number) {
  const limited: OpenMachine = async (image) => {
    const id = randomUUID();
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${LOCK})`);
      const [sum] = await tx
        .select({ minutes: sql<number>`coalesce(sum(${machineTime.minutes}), 0)::float` })
        .from(machineTime)
        .where(gt(machineTime.startedAt, new Date(Date.now() - WINDOW_MS)));
      if ((sum?.minutes ?? 0) + MOST_MINUTES > limitMinutes) {
        throw new Error("The monthly machine time of this site is used up.");
      }
      await tx.insert(machineTime).values({ id, startedAt: new Date(), minutes: MOST_MINUTES });
    });
    const started = Date.now();
    const settle = (cpuMs: number) =>
      db
        .update(machineTime)
        .set({ minutes: cpuMs / 60_000 })
        .where(eq(machineTime.id, id));
    const machine = await open(image).catch(async (cause) => {
      await settle(0);
      throw cause;
    });
    return {
      runCommand: (command) => machine.runCommand(command),
      writeFiles: (files) => machine.writeFiles(files),
      update: (changes) => machine.update(changes),
      delete: async () => {
        const cpuMs = await machine.delete();
        // Without a report, all processors count as busy the whole time.
        await settle(cpuMs ?? (Date.now() - started) * VCPUS);
        return cpuMs;
      },
    };
  };
  return limited;
}
