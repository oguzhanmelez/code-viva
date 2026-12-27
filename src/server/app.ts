import { randomUUID } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { VivaError } from "../connector/errors.ts";
import type { Database } from "../db/database.ts";
import { analyse } from "../exam/analysis.ts";
import { say } from "../exam/language.ts";
import { sampleRecords } from "../exam/sample.ts";
import {
  ANSWERS,
  type Confidence,
  type ExamQuestion,
  type MissingTest,
  type PointMark,
  type Prediction,
  type SelfRating,
  type Telling,
  type TestWriting,
} from "../exam/types.ts";
import { exampleQuestions, exampleSummaries } from "./examples.ts";
import { inLanguage, requestedLanguage } from "./language.ts";
import {
  answerQuestion,
  createExam,
  deleteWorkspace,
  dueQuestions,
  findExplanation,
  findGap,
  listRecords,
  rateExplanation,
  saveMarks,
  saveTest,
  viewExam,
} from "./store.ts";

export const COOKIE = "viva_workspace";
const QUESTIONS_PER_EXAM = 5;
const TELLS_PER_EXAM = 2;
/** Why no test could be written stays readable this long. */
const KEEP_FAILED_MS = 600_000;
const uuid = z.uuid();
const rating = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const newRating = z.object({
  selfRating: rating,
  pointsSaid: z.number().int().min(0).optional(),
});
const newExam = z.union([
  z.object({ example: z.string().max(100) }),
  z.object({ review: z.literal(true) }),
]);
const newAnswer = z.object({
  /** Left out for questions that are answered in words. */
  answer: z.enum(ANSWERS).optional(),
  option: z.number().int().min(0).max(9).optional(),
  confidence: rating,
  rationale: z.string().trim().max(2_000).default(""),
});

/** A random id in a cookie, created with the first exam. */
export const anonymousWorkspace = (c: Context) => uuid.safeParse(getCookie(c, COOKIE)).data;

export interface AppOptions {
  /** On the developer's own computer everything belongs to one fixed workspace. */
  workspaceId?: string;
  /** On the live site: the workspace of whoever is signed in. */
  signedInWorkspace?: (c: Context) => string | undefined;
  /** Needed behind a proxy, where the server itself only sees plain HTTP. */
  secureCookies?: boolean;
  /** Runs when somebody deletes everything they stored. */
  onDelete?: (c: Context) => Promise<void>;
  /** Asks the AI which points an explanation contains. Undefined when it may not or cannot. */
  readTelling?: (c: Context, question: Telling, words: string) => Promise<PointMark[] | undefined>;
  /**
   * Writes the test for a proven gap, or throws an error whose message the developer may read.
   * The request is over before this is, so whatever it needs from `c` it reads at once.
   */
  writeTest?: (c: Context, question: Prediction) => Promise<MissingTest>;
  /** Extra routes that go before the shared ones and use the same protections. */
  addRoutes?: (app: Hono) => void;
}

export function createApp(db: Database, options: AppOptions = {}): Hono {
  const app = new Hono();

  app.use((c, next) => inLanguage(requestedLanguage(c), next));
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
      },
    }),
  );
  app.use("/api/*", bodyLimit({ maxSize: 16 * 1024 }));
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    // Browsers cannot send this type across sites without asking first.
    const writes = c.req.method === "POST" || c.req.method === "PATCH";
    if (writes && !c.req.header("Content-Type")?.startsWith("application/json")) {
      return c.json({ error: say("JSON bekleniyor.", "JSON is expected.") }, 415);
    }
    return next();
  });
  app.onError((error, c) => {
    if (error instanceof HTTPException)
      return c.json({ error: say("Geçersiz istek.", "Invalid request.") }, error.status);
    console.error(error);
    return c.json(
      {
        error: say(
          "Beklenmeyen bir hata oldu. Tekrar dene.",
          "Something unexpected went wrong. Try again.",
        ),
      },
      500,
    );
  });

  const body = async (c: Context) => c.req.json().catch(() => undefined);
  const missing = (c: Context) => c.json({ error: say("Bulunamadı.", "Not found.") }, 404);
  const invalid = (c: Context) =>
    c.json({ error: say("Geçersiz istek.", "Invalid request.") }, 400);
  const knownWorkspace = (c: Context) => options.workspaceId ?? options.signedInWorkspace?.(c);
  const workspaceOf = (c: Context) => knownWorkspace(c) ?? anonymousWorkspace(c);
  options.addRoutes?.(app);

  app.get("/api/examples", (c) => c.json(exampleSummaries()));

  app.post("/api/exams", async (c) => {
    const input = newExam.safeParse(await body(c));
    if (!input.success) return invalid(c);
    const workspaceId = workspaceOf(c) ?? randomUUID();
    const review = "review" in input.data;
    const questions =
      "review" in input.data
        ? await dueQuestions(db, workspaceId, QUESTIONS_PER_EXAM)
        : pickQuestions(exampleQuestions(input.data.example) ?? []);
    if (questions.length === 0) return missing(c);
    const id = await createExam(db, {
      workspaceId,
      kind: review ? "review" : "example",
      title: review ? say("Tekrar", "Review") : (questions[0]?.project ?? ""),
      questions,
    });
    if (!knownWorkspace(c)) {
      setCookie(c, COOKIE, workspaceId, {
        httpOnly: true,
        sameSite: "Lax",
        secure: options.secureCookies ?? new URL(c.req.url).protocol === "https:",
        path: "/",
        maxAge: 365 * 86_400,
      });
    }
    return c.json({ id }, 201);
  });

  app.get("/api/exams/:id", async (c) => {
    const workspaceId = workspaceOf(c);
    const id = uuid.safeParse(c.req.param("id"));
    const exam = workspaceId && id.success && (await viewExam(db, workspaceId, id.data));
    if (exam) return c.json(exam);
    return c.json(
      {
        error: say(
          "Bu sözlü bulunamadı ya da hazırlığı yarıda kaldı.",
          "This viva was not found, or its preparation stopped halfway.",
        ),
      },
      404,
    );
  });

  app.post("/api/exams/:id/answers/:question", async (c) => {
    const input = newAnswer.safeParse(await body(c));
    if (!input.success) return invalid(c);
    const workspaceId = workspaceOf(c);
    const id = uuid.safeParse(c.req.param("id"));
    if (!workspaceId || !id.success) return missing(c);
    const answer = { ...input.data, confidence: input.data.confidence as Confidence };
    const result = await answerQuestion(db, workspaceId, id.data, c.req.param("question"), answer);
    if (result === "incomplete") return invalid(c);
    return result ? c.json(result) : missing(c);
  });

  app.patch("/api/exams/:id/answers/:question", async (c) => {
    const input = newRating.safeParse(await body(c));
    if (!input.success) return invalid(c);
    const workspaceId = workspaceOf(c);
    const id = uuid.safeParse(c.req.param("id"));
    if (!workspaceId || !id.success) return missing(c);
    const { selfRating, pointsSaid } = input.data;
    const question = c.req.param("question");
    const done = await rateExplanation(
      db,
      workspaceId,
      id.data,
      question,
      selfRating as SelfRating,
      pointsSaid,
    );
    return done ? c.body(null, 204) : missing(c);
  });

  const readings = new Map<string, Promise<PointMark[] | undefined>>();
  // Apart from the answer itself, so that the reveal never waits for the AI.
  app.post("/api/exams/:id/answers/:question/marks", async (c) => {
    const workspaceId = workspaceOf(c);
    const id = uuid.safeParse(c.req.param("id"));
    if (!workspaceId || !id.success) return missing(c);
    const questionId = c.req.param("question");
    const told = await findExplanation(db, workspaceId, id.data, questionId);
    if (!told) return missing(c);
    const { question, words, rated } = told;
    let { marks } = told;
    if (!marks && !rated && question.reader && options.readTelling) {
      const key = `${id.data}/${questionId}`;
      // Two requests for one answer share one paid reading.
      let reading = readings.get(key);
      if (!reading) {
        reading = options
          .readTelling(c, question, words)
          .then(async (found) => {
            if (found) await saveMarks(db, id.data, questionId, found);
            return found;
          })
          .finally(() => readings.delete(key));
        readings.set(key, reading);
      }
      marks = await reading.catch((cause: Error) => {
        // The message only: the whole error holds what the developer wrote.
        console.error(`Reading an answer failed: ${cause.message}`);
        return undefined;
      });
    }
    // Without a suggestion the developer compares alone, so this is no error.
    return c.json({ ...(marks && { marks }) });
  });

  const testWork = new Map<string, TestWriting>();
  // Takes minutes, so the page starts the work and then asks how far it is.
  app.on(["GET", "POST"], "/api/exams/:id/answers/:question/test", async (c) => {
    const workspaceId = workspaceOf(c);
    const id = uuid.safeParse(c.req.param("id"));
    if (!workspaceId || !id.success) return missing(c);
    const questionId = c.req.param("question");
    const gap = await findGap(db, workspaceId, id.data, questionId);
    if (!gap) return missing(c);
    if (gap.test) return c.json({ state: "done", test: gap.test } satisfies TestWriting);
    const key = `${id.data}/${questionId}`;
    const known = testWork.get(key) ?? { state: "none" };
    const { writeTest } = options;
    if (c.req.method === "GET" || known.state === "writing" || !writeTest) return c.json(known);

    // Remembered before any waiting, so that two clicks pay for one test.
    testWork.set(key, { state: "writing" });
    void writeTest(c, gap.question)
      .then(async (test) => {
        await saveTest(db, id.data, questionId, test);
        testWork.delete(key);
      })
      .catch((cause: Error) => {
        console.error(`Writing a test failed: ${cause.message}`);
        const error =
          cause instanceof VivaError
            ? cause.message
            : say("Beklenmeyen bir hata oldu.", "Something unexpected went wrong.");
        testWork.set(key, { state: "failed", error });
        setTimeout(() => testWork.delete(key), KEEP_FAILED_MS).unref();
      });
    return c.json({ state: "writing" } satisfies TestWriting, 202);
  });

  app.get("/api/analysis", async (c) => {
    const workspaceId = workspaceOf(c);
    return c.json(analyse(workspaceId ? await listRecords(db, workspaceId) : []));
  });
  app.get("/api/analysis/sample", (c) => c.json(analyse(sampleRecords())));

  app.delete("/api/workspace", async (c) => {
    const workspaceId = workspaceOf(c);
    if (workspaceId) await deleteWorkspace(db, workspaceId);
    await options.onDelete?.(c);
    deleteCookie(c, COOKIE, { path: "/" });
    return c.body(null, 204);
  });

  app.all("/api/*", missing);
  return app;
}

/** Predictions first, then what has to be told, so that the exam gets harder. */
function pickQuestions(questions: ExamQuestion[]): ExamQuestion[] {
  const mixed = shuffle(questions);
  const tells = mixed.filter(({ type }) => type === "tell").slice(0, TELLS_PER_EXAM);
  const predictions = mixed.filter(({ type }) => type !== "tell");
  return [...predictions.slice(0, QUESTIONS_PER_EXAM - tells.length), ...tells];
}

function shuffle<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);
}
