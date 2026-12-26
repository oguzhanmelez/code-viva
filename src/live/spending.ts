import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Trace } from "../agent/question-agent.ts";
import { VivaError } from "../connector/errors.ts";
import type { Database } from "../db/database.ts";
import { say } from "../exam/language.ts";
import { spending } from "./tables.ts";

export interface Limits {
  /** Exams one person may prepare in a day. */
  perPerson: number;
  /** What everybody together may cost in a day. */
  dayUsd: number;
  /** What the site may cost in total. */
  totalUsd: number;
  /** The most one exam may cost. This much is set aside before it starts. */
  examUsd: number;
}

/** Any fixed number; it only has to be the same for every reservation. */
const LOCK = 4_601;
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());

/** 3 x 0.05 is slightly more than 0.15 in floating point. */
const exceeds = (sum: number, limit: number) => sum > limit + 1e-9;

/** Money is set aside before the AI is asked, so that parallel requests cannot overspend. */
export function createSpending(db: Database, limits: Limits) {
  const used = async (person: string) =>
    db.$count(spending, and(eq(spending.person, person), eq(spending.day, today())));

  return {
    left: async (person: string) => Math.max(0, limits.perPerson - (await used(person))),

    async reserve(person: string): Promise<string> {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(${LOCK})`);
        const [sums] = await tx
          .select({
            own: sql<number>`count(*) filter (where ${spending.person} = ${person} and ${spending.day} = ${today()})::int`,
            day: sql<number>`coalesce(sum(${spending.costUsd}) filter (where ${spending.day} = ${today()}), 0)::float`,
            total: sql<number>`coalesce(sum(${spending.costUsd}), 0)::float`,
          })
          .from(spending);
        const { own = 0, day = 0, total = 0 } = sums ?? {};
        if (own >= limits.perPerson) {
          throw new VivaError(
            say(
              `Bugünkü ${limits.perPerson} sözlü hakkın doldu. Yarın yeniden gel ya da Kod Sözlüsü'nü kendi bilgisayarına kur; orada sınır yok.`,
              `You have used your ${limits.perPerson} vivas for today. Come back tomorrow, or install Code Viva on your own computer; there is no limit there.`,
            ),
          );
        }
        if (exceeds(total + limits.examUsd, limits.totalUsd)) {
          throw new VivaError(
            say(
              "Sitenin AI bütçesi bitti, yeni sözlü hazırlanamıyor. Hazır projelerle deneyebilir ya da kendi bilgisayarına kurabilirsin.",
              "The site's AI budget is used up, so no new vivas can be prepared. You can try the ready projects or install it on your own computer.",
            ),
          );
        }
        if (exceeds(day + limits.examUsd, limits.dayUsd)) {
          throw new VivaError(
            say(
              "Sitenin bugünkü AI bütçesi doldu. Yarın yeniden gel; hazır projeler şimdi de açık.",
              "The site's AI budget for today is used up. Come back tomorrow; the ready projects are still open.",
            ),
          );
        }
        const id = randomUUID();
        await tx.insert(spending).values({ id, person, day: today(), costUsd: limits.examUsd });
        return id;
      });
    },

    /** Replaces what was set aside with what it really cost. */
    async settle(id: string, trace: Trace | undefined): Promise<void> {
      if (!trace || trace.steps.length === 0) {
        // The AI was never reached, so it costs nobody anything.
        await db.delete(spending).where(eq(spending.id, id));
        return;
      }
      const costUsd = trace.steps.reduce((sum, step) => sum + step.costUsd, 0);
      // An answer without a price may still be billed: then the full amount stays set aside.
      if (trace.steps.some((step) => step.costUsd === 0)) return;
      await db.update(spending).set({ costUsd }).where(eq(spending.id, id));
    },
  };
}
