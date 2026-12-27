import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { beforeAll, expect, test, vi } from "vitest";
import { VivaError } from "../../src/connector/errors.ts";
import { answers, type Database } from "../../src/db/database.ts";
import { openLocalDatabase } from "../../src/db/local.ts";
import type { Analysis } from "../../src/exam/analysis.ts";
import type {
  ExamQuestion,
  ExamView,
  PointMark,
  ProjectRecord,
  Scenario,
  Telling,
} from "../../src/exam/types.ts";
import { createApp } from "../../src/server/app.ts";
import { exampleQuestions } from "../../src/server/examples.ts";
import { inLanguage } from "../../src/server/language.ts";
import { createExam, readProjectRecord } from "../../src/server/store.ts";

let app: Hono;
let db: Database;
beforeAll(async () => {
  db = await openLocalDatabase();
  app = createApp(db);
});

/** A visitor with their own cookie. */
function visitor() {
  let cookie = "";
  return async (method: string, path: string, body?: unknown) => {
    const response = await app.request(path, {
      method,
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    cookie = response.headers.get("Set-Cookie")?.split(";")[0] ?? cookie;
    return response;
  };
}
const start = async (call: ReturnType<typeof visitor>) => {
  const response = await call("POST", "/api/exams", { example: "quick-lru" });
  const { id } = (await response.json()) as { id: string };
  const exam = (await (await call("GET", `/api/exams/${id}`)).json()) as ExamView;
  return { id, exam, first: exam.questions[0]?.id ?? "" };
};
const truth = (id: string) => {
  const question = exampleQuestions("quick-lru")?.find((q) => q.id === id);
  return question?.type === undefined ? question : undefined;
};

test("keeps the answer on the server until the developer has answered", async () => {
  const call = visitor();
  const { id, exam, first } = await start(call);
  expect(exam.questions).toHaveLength(5);
  const before = JSON.stringify(exam);
  for (const secret of ["outcome", "explanation", "failingTests", "proof"]) {
    expect(before).not.toContain(`"${secret}"`);
  }
  const path = `/api/exams/${id}/answers/${first}`;
  const outcome = truth(first)?.outcome;
  const wrong = outcome === "caught" ? "survived" : "caught";
  const response = await call("POST", path, { answer: wrong, confidence: 3, rationale: "çünkü" });
  expect(await response.json()).toMatchObject({
    given: { correct: false, rationale: "çünkü" },
    reveal: { outcome },
  });
  // Changing the answer after seeing the result must not count.
  const again = await call("POST", path, { answer: outcome, confidence: 3 });
  expect(await again.json()).toMatchObject({ given: { answer: wrong, correct: false } });

  expect((await call("PATCH", path, { selfRating: 2 })).status).toBe(204);
  const analysis = (await (await call("GET", "/api/analysis")).json()) as Analysis;
  expect(analysis).toMatchObject({ answers: 1, correct: 0, explained: { total: 1 } });
  expect(analysis.certainButWrong).toHaveLength(1);
});

test("asks and answers in English when the page is in English", async () => {
  const call = (path: string, body?: unknown) =>
    app.request(path, {
      method: body ? "POST" : "GET",
      headers: { Cookie: "viva_lang=en", "Content-Type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  expect(await (await call("/api/nothing")).json()).toEqual({ error: "Not found." });
  const [example] = (await (await call("/api/examples")).json()) as { description: string }[];
  expect(example?.description).toMatch(/^A small cache/);
  const response = await call("/api/exams", { example: "golang-lru" });
  const cookie = `viva_lang=en; ${response.headers.get("Set-Cookie")?.split(";")[0]}`;
  const { id } = (await response.json()) as { id: string };
  const exam = await app.request(`/api/exams/${id}`, { headers: { Cookie: cookie } });
  expect(await exam.text()).not.toMatch(/[çğışöüÇĞİŞÖÜ]/);
  // Two requests at the same time keep their own language.
  const [english, turkish] = await Promise.all([call("/api/x"), app.request("/api/x")]);
  expect([await english.json(), await turkish.json()]).toEqual([
    { error: "Not found." },
    { error: "Bulunamadı." },
  ]);
});

test.each(["quick-lru", "python-slugify", "golang-lru"])(
  "translates only the words of %s",
  (slug) => {
    const own = exampleQuestions(slug) ?? [];
    const english = inLanguage("en", () => exampleQuestions(slug)) ?? [];
    expect(english).toHaveLength(own.length);
    for (const [at, question] of own.entries()) {
      const { question: text, explanation, ...rest } = english[at] as ExamQuestion;
      expect(text).not.toBe(question.question);
      expect(`${text} ${explanation}`).not.toMatch(/[çğışöüÇĞİŞÖÜ]/);
      const { question: _q, explanation: _e, ...result } = question;
      if (question.type === undefined) expect(rest).toEqual(result);
      if (question.type === "tell") {
        expect((english[at] as Telling).points).toHaveLength(question.points.length);
        expect((english[at] as Telling).check === undefined).toBe(question.check === undefined);
      }
    }
  },
);

const telling: Telling = {
  id: "t1",
  type: "tell",
  aspect: "limit",
  project: "files",
  topic: "boundary",
  file: "upload.ts",
  question: "Excel yüklerken bir sınır var mı?",
  explanation: "En fazla 10 MB; aşan dosya reddedilir.",
  points: ["Sınır 10 MB", "Aşan dosya reddedilir"],
  evidence: [{ file: "upload.ts", lines: [{ kind: "quoted", number: 1, text: "MAX = 10" }] }],
};

test("shows how something works only after the developer told it, and keeps it out of the analysis score", async () => {
  const workspaceId = crypto.randomUUID();
  const own = createApp(db, { workspaceId });
  const id = await createExam(db, {
    workspaceId,
    kind: "own",
    title: "files",
    questions: [telling],
  });
  const call = async (method: string, path: string, body?: unknown) =>
    own.request(`/api${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const before = await (await call("GET", `/exams/${id}`)).text();
  for (const secret of ["explanation", "points", "evidence", "reveal"]) {
    expect(before).not.toContain(`"${secret}"`);
  }
  const path = `/exams/${id}/answers/t1`;
  // A guess from three choices is no explanation.
  expect((await call("POST", path, { answer: "caught", confidence: 3 })).status).toBe(400);
  const told = await call("POST", path, { confidence: 3, rationale: "10 MB, fazlası olmaz" });
  expect(await told.json()).toMatchObject({
    given: { rationale: "10 MB, fazlası olmaz", correct: false },
    reveal: { points: telling.points },
  });
  const analysis = async () => (await (await call("GET", "/analysis")).json()) as Analysis;
  // Not judged yet, so it counts nowhere.
  expect(await analysis()).toMatchObject({ answers: 0, untold: [] });
  // More points than the answer has cannot lift the grade.
  await call("PATCH", path, { selfRating: 2, pointsSaid: 9 });
  const given = async () => {
    const exam = (await (await call("GET", `/exams/${id}`)).json()) as ExamView;
    return exam.questions[0]?.given;
  };
  expect(await given()).toMatchObject({ selfRating: 2, pointsSaid: 2, correct: false });
  await call("PATCH", path, { selfRating: 2, pointsSaid: 1 });
  expect(await given()).toMatchObject({ pointsSaid: 1 });
  const { told: aspects, untold, trend, answers: graded } = await analysis();
  expect(aspects[0]).toEqual({ aspect: "limit", total: 1, full: 0, recent: [2] });
  expect(untold).toHaveLength(1);
  expect([trend.length, graded]).toEqual([0, 0]);
  await call("PATCH", path, { selfRating: 3 });
  expect((await analysis()).untold).toEqual([]);
});

test("the AI only suggests, once, and only about answers it may read", async () => {
  const workspaceId = crypto.randomUUID();
  const marks: PointMark[] = [
    { said: true, quote: "10 MB" },
    { said: false, reason: "Eksik." },
  ];
  const read: string[] = [];
  let works = false;
  const own = createApp(db, {
    workspaceId,
    readTelling: async (_c, { id }, words) => {
      read.push(`${id}: ${words}`);
      if (!works) throw new Error("no connection");
      return marks;
    },
  });
  const id = await createExam(db, {
    workspaceId,
    kind: "own",
    title: "files",
    questions: [{ ...telling, reader: "AI" }, { ...telling, id: "ready" }, scenario],
  });
  const send = (method: string, path: string, body: unknown, from = own) =>
    from.request(`/api/exams/${id}/answers/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const ask = async (question: string) => (await send("POST", `${question}/marks`, {})).json();

  // Before the answer is locked, a suggestion would give the points away.
  expect((await send("POST", "t1/marks", {})).status).toBe(404);
  for (const question of ["t1", "ready"]) {
    await send("POST", question, { confidence: 2, rationale: "10 MB" });
  }
  await send("POST", "r1", { confidence: 2, option: 1 });
  expect((await send("POST", "r1/marks", {})).status).toBe(404);
  const stranger = createApp(db, { workspaceId: crypto.randomUUID() });
  expect((await send("POST", "t1/marks", {}, stranger)).status).toBe(404);
  expect(await ask("ready")).toEqual({});
  expect(read).toEqual([]);

  // A failure is no error for the developer, who then compares alone.
  expect(await ask("t1")).toEqual({});
  works = true;
  expect(await Promise.all([ask("t1"), ask("t1")])).toEqual([{ marks }, { marks }]);
  expect(await ask("t1")).toEqual({ marks });
  expect(read).toEqual(["t1: 10 MB", "t1: 10 MB"]);

  // Nothing is graded until the developer decides.
  const exam = async () => (await (await own.request(`/api/exams/${id}`)).json()) as ExamView;
  expect((await exam()).questions[0]?.given).toMatchObject({ selfRating: null, correct: false });
  await send("PATCH", "t1", { selfRating: 3 });
  expect((await exam()).questions[0]?.given).toMatchObject({ selfRating: 3, correct: true });
});

const scenario: Scenario = {
  id: "r1",
  type: "run",
  project: "files",
  topic: "boundary",
  file: "upload.ts",
  question: "Sınırdan büyük dosya yüklenirse ne olur?",
  options: ["Yüklenir", "Reddedilir", "Yarım kalır"],
  correctOption: 1,
  program: "console.log(1)",
  output: "RangeError",
  explanation: "Boyut önce kontrol edilir.",
  evidence: telling.evidence,
};

test("opens the reference sheet only after the last answer", async () => {
  const workspaceId = crypto.randomUUID();
  const own = createApp(db, { workspaceId });
  const answer = "Dosya önce ölçülür, sonra kaydedilir.";
  const entry = { aspect: "how" as const, question: "Nasıl?", answer, evidence: [] };
  const id = await createExam(db, {
    workspaceId,
    kind: "own",
    title: "files",
    questions: [scenario, telling],
    details: { brief: [entry], projectId: "p1", change: "PR 7" },
  });
  const send = (question: string, body: object) =>
    own.request(`/api/exams/${id}/answers/${question}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confidence: 2, ...body }),
    });
  const read = async () => (await own.request(`/api/exams/${id}`)).text();
  const record = (): Promise<ProjectRecord> => readProjectRecord(db, workspaceId, "p1");

  const before = await read();
  for (const secret of ["correctOption", "output", "program", "brief"]) {
    expect(before).not.toContain(`"${secret}"`);
  }
  expect((await record()).sheets).toEqual([]);
  expect((await send("r1", { answer: "caught" })).status).toBe(400);
  expect((await send("r1", { option: 7 })).status).toBe(400);
  const wrong = await (await send("r1", { option: 0 })).json();
  expect(wrong).toMatchObject({
    given: { option: 0, correct: false },
    reveal: { correctOption: 1 },
  });
  expect(await read()).not.toContain(answer);
  await send("t1", { rationale: "Kaydedilir, sınırı bilmiyorum" });
  expect(await read()).toContain(answer);

  const { sheets, unclear, exams } = await record();
  expect(sheets).toMatchObject([{ change: "PR 7", entries: [{ answer }] }]);
  expect(unclear.map(({ question }) => question)).toContain(scenario.question);
  expect(exams).toMatchObject([{ questions: 2, answered: 2, known: 0 }]);
  expect((await readProjectRecord(db, crypto.randomUUID(), "p1")).exams).toEqual([]);
});

test("a question answered right later is no longer one to study", async () => {
  const workspaceId = crypto.randomUUID();
  const own = createApp(db, { workspaceId });
  for (const option of [0, 1]) {
    const id = await createExam(db, {
      workspaceId,
      kind: "own",
      title: "files",
      questions: [scenario],
      details: { projectId: "p1" },
    });
    await own.request(`/api/exams/${id}/answers/r1`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confidence: 2, option }),
    });
    const { unclear } = await readProjectRecord(db, workspaceId, "p1");
    expect(unclear).toHaveLength(option === 0 ? 1 : 0);
  }
});

test("separates visitors from each other", async () => {
  const owner = visitor();
  const { id, first } = await start(owner);
  const stranger = visitor();
  await start(stranger);
  const answer = { answer: "caught", confidence: 1 };
  expect((await stranger("GET", `/api/exams/${id}`)).status).toBe(404);
  expect((await stranger("POST", `/api/exams/${id}/answers/${first}`, answer)).status).toBe(404);
  await owner("POST", `/api/exams/${id}/answers/${first}`, answer);
  const rating = await stranger("PATCH", `/api/exams/${id}/answers/${first}`, { selfRating: 1 });
  expect(rating.status).toBe(404);
});

test("asks a wrong answer again the next day", async () => {
  const call = visitor();
  const { id, first } = await start(call);
  const wrong = truth(first)?.outcome === "caught" ? "survived" : "caught";
  await call("POST", `/api/exams/${id}/answers/${first}`, { answer: wrong, confidence: 2 });
  expect((await call("POST", "/api/exams", { review: true })).status).toBe(404);

  const yesterday = new Date(Date.now() - 25 * 3_600_000);
  await db.update(answers).set({ answeredAt: yesterday }).where(eq(answers.examId, id));
  const review = (await (await call("POST", "/api/exams", { review: true })).json()) as {
    id: string;
  };
  const exam = (await (await call("GET", `/api/exams/${review.id}`)).json()) as ExamView;
  expect(exam.kind).toBe("review");
  expect(exam.questions.map((question) => question.id)).toEqual([first]);
  expect(exam.questions[0]).not.toHaveProperty("reveal");
});

test("deletes everything on request", async () => {
  const call = visitor();
  const { id } = await start(call);
  expect((await call("DELETE", "/api/workspace")).status).toBe(204);
  expect((await call("GET", `/api/exams/${id}`)).status).toBe(404);
});

test("rejects bad input", async () => {
  const call = visitor();
  const { id, first } = await start(call);
  const path = `/api/exams/${id}/answers/${first}`;
  expect((await call("POST", path, { answer: "maybe", confidence: 1 })).status).toBe(400);
  expect((await call("POST", path, { answer: "caught", confidence: 9 })).status).toBe(400);
  expect((await call("POST", "/api/exams", { example: "nope" })).status).toBe(404);
  expect((await call("POST", "/api/exams", { review: true })).status).toBe(404); // Nothing due.
  expect((await call("GET", "/api/exams/not-an-id")).status).toBe(404);
  expect((await call("POST", "/api/exams", { example: "x".repeat(20_000) })).status).toBe(413);
  const form = await app.request("/api/exams", { method: "POST", body: "example=quick-lru" });
  expect(form.status).toBe(415);
});

test("writes the test for a gap once, only for its owner and only after the answer", async () => {
  const gap = exampleQuestions("quick-lru")?.find((q) => q.type === undefined && q.proof);
  if (!gap || gap.type !== undefined) throw new Error("The ready project has a proven gap.");
  const workspaceId = "7f0c6f0e-0f53-4b1c-9b57-0c4f1c0a9d11";
  const edit = { file: gap.file, find: "a", replace: "secret edit" };
  const origin = { writer: "some AI", from: { folder: "/secret/folder" } };
  const id = await createExam(db, {
    workspaceId,
    kind: "own",
    title: "x",
    questions: [{ ...gap, edit, origin }],
  });
  const test = { file: "gap.test.js", content: "x", failingTests: ["notices it"] };
  const finish: ((error?: Error) => void)[] = [];
  const writeTest = () =>
    new Promise<typeof test>((done, fail) => {
      finish.push((error) => (error ? fail(error) : done(test)));
    });
  const own = createApp(db, { workspaceId, writeTest });
  const other = createApp(db, { workspaceId: "11111111-1111-4111-8111-111111111111", writeTest });
  const path = `/api/exams/${id}/answers/${gap.id}`;
  const call = async (method: string, at: string, body?: unknown, target = own) => {
    const response = await target.request(at, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  expect((await call("POST", `${path}/test`, {})).status).toBe(404);
  const answered = await call("POST", path, { answer: "survived", confidence: 2 });
  expect(answered.body.reveal.testWriter).toBe("some AI");
  expect(JSON.stringify(answered.body)).not.toMatch(/secret/);
  expect((await call("POST", `${path}/test`, {}, other)).status).toBe(404);
  expect((await call("GET", `${path}/test`)).body).toEqual({ state: "none" });
  expect(finish).toHaveLength(0);

  expect((await call("POST", `${path}/test`, {})).body).toEqual({ state: "writing" });
  expect((await call("POST", `${path}/test`, {})).body).toEqual({ state: "writing" });
  expect(finish).toHaveLength(1);
  finish[0]?.(new VivaError("Kod değişmiş."));
  const settled = (state: string) =>
    vi.waitFor(async () => {
      const { body } = await call("GET", `${path}/test`);
      expect(body.state).toBe(state);
      return body;
    });
  expect(await settled("failed")).toEqual({ state: "failed", error: "Kod değişmiş." });

  await call("POST", `${path}/test`, {});
  finish[1]?.();
  expect(await settled("done")).toEqual({ state: "done", test });
  await call("POST", `${path}/test`, {});
  expect(finish).toHaveLength(2);
});

test("offers no test for the ready projects", async () => {
  const call = visitor();
  const { id, exam } = await start(call);
  for (const { id: question } of exam.questions) {
    const path = `/api/exams/${id}/answers/${question}`;
    const body = { answer: "survived", option: 0, confidence: 1, rationale: "bilmem" };
    expect(JSON.stringify(await (await call("POST", path, body)).json())).not.toContain(
      "testWriter",
    );
    expect((await call("POST", `${path}/test`, {})).status).toBe(404);
  }
});
