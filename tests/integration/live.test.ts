// The live site with a real Postgres and git. The model and GitHub are fake.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { Trace } from "../../src/agent/question-agent.ts";
import type { ExamView, Preparation } from "../../src/exam/types.ts";
import { createLiveApp } from "../../src/live/app.ts";
import { createSpending } from "../../src/live/spending.ts";
import { openLiveDatabase, sessions, spending, users } from "../../src/live/tables.ts";

const LINE = "return total >= 500 ? 0 : 40;";
const evidence = [{ file: "cart.js", text: LINE }];
const tell = (aspect: string, question: string) => ({
  topic: "boundary",
  aspect,
  question,
  explanation: "Sepet 500 ve üzerindeyse kargo ücretsizdir, altında kalırsa 40 alınır.",
  points: ["Sınır 500", "Altında 40 alınır"],
  evidence,
});
const SCRIPT: [tool: string, input: unknown][] = [
  [
    "submit_tell_questions",
    {
      questions: [
        tell("choice", "Kargo her siparişte aynı mı, yoksa sepete göre değişiyor mu?"),
        tell("choice", "Kargo sepetin tutarına göre mi, yoksa ürün sayısına göre mi belirleniyor?"),
        tell("limit", "Kargo hangi tutardan sonra ücretsiz oluyor?"),
        tell("why", "Sınır bir lira yukarı alınsaydı ne ters giderdi?"),
      ],
    },
  ],
  [
    "submit_brief",
    {
      entries: ["how", "limit", "why"].map((aspect) => ({
        aspect,
        question: "Kargo ücreti nasıl hesaplanıyor?",
        answer: "Sepet 500 ve üzerindeyse kargo ücretsizdir, altındaysa 40 alınır.",
        evidence,
      })),
    },
  ],
];
const limits = { perPerson: 3, dayUsd: 0.5, totalUsd: 5, examUsd: 0.05 };
const SITE = "https://viva.example";

let folder: string;
let container: string;
let model: Server;
let live: Awaited<ReturnType<typeof openLiveDatabase>>;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "code-viva-live-"));
  const options = ["-e", "POSTGRES_PASSWORD=local", "-p", "127.0.0.1::5432"];
  container = execFileSync("docker", ["run", "--rm", "-d", ...options, "postgres:17-alpine"])
    .toString()
    .trim();
  const address = execFileSync("docker", ["port", container, "5432"]).toString().trim();
  const url = `postgres://postgres:local@${address}/postgres`;
  await vi.waitFor(
    async () => {
      const client = new pg.Client({ connectionString: url });
      client.on("error", () => undefined);
      await client.connect();
      await client.end();
    },
    { timeout: 60_000, interval: 500 },
  );
  live = await openLiveDatabase(url);
  await live.close();
  live = await openLiveDatabase(url); // Starting again on existing tables must work.

  const repo = join(folder, "repos", "ada", "cart");
  await cp("tests/fixtures/js", repo, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo });
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "init");

  model = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const { messages } = JSON.parse(body) as { messages: { role: string }[] };
    const turn = messages.filter(({ role }) => role === "assistant").length;
    const [name, input] = SCRIPT[turn] ?? [];
    const call = { name, arguments: JSON.stringify(input) };
    const message = {
      role: "assistant",
      content: null,
      tool_calls: [{ id: `call-${turn}`, type: "function", function: call }],
    };
    const choices = [{ index: 0, finish_reason: "tool_calls", message }];
    const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
    response.setHeader("Content-Type", "application/json");
    response.end(
      JSON.stringify({
        id: "x",
        object: "chat.completion",
        created: 0,
        model: "x",
        choices,
        usage,
      }),
    );
  });
  await new Promise<void>((done) => model.listen(0, "127.0.0.1", done));
  vi.stubEnv("VIVA_HOME", folder);
  vi.stubEnv("VIVA_MODEL", "fake");
  vi.stubEnv("VIVA_MODEL_URL", `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1`);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  model?.close();
  await live?.close();
  if (container) execFileSync("docker", ["rm", "-f", container]);
  await rm(folder, { recursive: true, force: true });
});

test("prepares an exam about a connected repository and counts what it cost", async () => {
  const { db } = live;
  const app = createLiveApp(db, {
    github: { clientId: "x", clientSecret: "x", publicUrl: SITE },
    limits,
    openSandbox: () => Promise.reject(new Error("no sandbox in this test")),
  });
  const workspaceId = crypto.randomUUID();
  await db.insert(users).values({ githubId: 1, login: "ada", workspaceId });
  const tokenHash = createHash("sha256").update("token").digest("base64url");
  const expiresAt = new Date(Date.now() + 60_000);
  await db.insert(sessions).values({ tokenHash, githubId: 1, expiresAt });
  const { projects } = await import("../../src/live/tables.ts");
  const source = "https://github.com/ada/cart";
  const row = { workspaceId, id: "cart", name: "cart", source, usedAt: new Date() };
  await db.insert(projects).values(row);

  const call = async <T>(method: string, path: string, body?: unknown) => {
    const response = await app.request(`${SITE}${path}`, {
      method,
      headers: { Cookie: "viva_session=token", "Content-Type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return (await response.json()) as T;
  };
  const scope = { kind: "part", paths: ["cart.js"] };
  const { id } = await call<Preparation>("POST", "/api/projects/cart/exams", { scope });
  const exam = await vi.waitFor(
    async () => {
      const view = await call<ExamView | Preparation>("GET", `/api/exams/${id}`);
      if ("stage" in view) throw new Error(`${view.stage} ${view.error}`);
      return view;
    },
    { timeout: 30_000, interval: 200 },
  );
  expect(exam.questions).toHaveLength(4);
  expect(exam.questions[0]).toMatchObject({ aspect: "choice", project: "cart" });
  expect(exam.details.note).toContain("yalnızca koda dayanıyor");
  // The fake model names no price, so the full amount stays set aside.
  expect(await db.select().from(spending)).toMatchObject([{ costUsd: 0.05 }]);
  await db.delete(spending);
});

test("requests that arrive together on several connections cannot overspend", async () => {
  const { db } = live;
  const money = createSpending(db, limits);
  const people = Array.from({ length: 40 }, (_, index) => `person-${index % 20}`);
  const results = await Promise.allSettled(people.map((person) => money.reserve(person)));
  const granted = results.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
  expect(granted).toHaveLength(10);
  const trace = { steps: [{ costUsd: 0.01 }] } as unknown as Trace;
  await Promise.all(granted.map((id) => money.settle(id, trace)));
  await money.reserve("late");
});
