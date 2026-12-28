import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import type { Hono } from "hono";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Trace } from "../../src/agent/question-agent.ts";
import type { Database } from "../../src/db/database.ts";
import { openLocalDatabase } from "../../src/db/local.ts";
import type {
  Prediction,
  Preparation,
  Session,
  Telling,
  TestWriting,
} from "../../src/exam/types.ts";
import { createLiveApp } from "../../src/live/app.ts";
import { limitMachineTime } from "../../src/live/machine-time.ts";
import { createSpending } from "../../src/live/spending.ts";
import {
  LIVE_SETUP_SQL,
  machineTime,
  projects,
  sessions,
  spending,
} from "../../src/live/tables.ts";
import { createExam } from "../../src/server/store.ts";

const SITE = "https://viva.example";
const github = { clientId: "client", clientSecret: "not-a-real-one", publicUrl: SITE };
const limits = { perPerson: 2, dayUsd: 1, totalUsd: 5, examUsd: 0.05 };
const ACCOUNTS: Record<string, { id: number; login: string }> = {
  "code-ada": { id: 1, login: "ada" },
  "code-can": { id: 2, login: "can" },
};

const repo = { private: false, fork: false, size: 40, language: "TypeScript", pushed_at: null };
const REPOS = [
  { ...repo, name: "cart", pushed_at: "2026-12-20T10:00:00Z" },
  { ...repo, name: "notes", language: null },
  { ...repo, name: "secret", private: true },
  { ...repo, name: "copied", fork: true },
  { ...repo, name: "empty", size: 0 },
  { ...repo, name: "huge", size: 900_000 },
];

let home: string;
let db: Database;
let app: Hono;
/** What was sent to GitHub to sign somebody in. */
let exchanges: Record<string, string>[];

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "code-viva-live-"));
  vi.stubEnv("VIVA_HOME", home);
  vi.stubEnv("VIVA_MODEL_URL", "http://127.0.0.1:1/v1");
  vi.stubEnv("VIVA_MODEL", "some-model");
  // A repository that was already downloaded, so that nothing has to come from GitHub.
  const folder = join(home, "repos", "ada", "cart");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "cart.js"), "export const limit = 10;\n");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: folder });
  git("init", "-q");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "init");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

beforeEach(async () => {
  db = await openLocalDatabase();
  for (const statement of LIVE_SETUP_SQL) await db.execute(sql.raw(statement));
  app = createLiveApp(db, {
    github,
    limits,
    openSandbox: () => Promise.reject(new Error("none in this test")),
  });
  exchanges = [];
  let token = "";
  vi.stubGlobal("fetch", async (address: string | URL, init: RequestInit = {}) => {
    const url = String(address);
    if (url === "https://github.com/login/oauth/access_token") {
      const body = JSON.parse(String(init.body)) as Record<string, string>;
      exchanges.push(body);
      token = body.code ?? "";
      // GitHub reports a bad code with the status 200.
      return Response.json(token in ACCOUNTS ? { access_token: token } : { error: "bad" });
    }
    if (url === "https://api.github.com/user") return Response.json(ACCOUNTS[token]);
    if (url.startsWith("https://api.github.com/users/ada/repos?")) return Response.json(REPOS);
    throw new Error(`Unexpected request to ${url}`);
  });
});
afterEach(() => vi.unstubAllGlobals());

/** A browser that keeps its cookies. */
function browser() {
  const cookies = new Map<string, string>();
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await app.request(`${SITE}${path}`, {
      method,
      headers: {
        Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        "Content-Type": "application/json",
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    for (const line of response.headers.getSetCookie()) {
      const [, name = "", value = ""] = line.match(/^([^=]+)=([^;]*)/) ?? [];
      if (/max-age=0/i.test(line)) cookies.delete(name);
      else cookies.set(name, value);
    }
    return response;
  };
  const signIn = async (code: string, callback = "/sign-in/github/callback") => {
    const start = await call("GET", "/sign-in/github");
    const address = new URL(start.headers.get("Location") ?? "");
    const state = address.searchParams.get("state");
    const back = await call("GET", `${callback}?code=${code}&state=${state}`);
    return { address, back };
  };
  const session = async () => (await call("GET", "/api/session")).json() as Promise<Session>;
  return { call, signIn, session, cookies };
}

/** Puts the prepared repository in somebody's list. */
async function giveProject(user: ReturnType<typeof browser>, id = "cart") {
  const [row] = (
    (await db.execute(
      sql`select workspace_id from users u join sessions s using (github_id)
          where s.token_hash = ${createHash("sha256")
            .update(user.cookies.get("viva_session") ?? "")
            .digest("base64url")}`,
    )) as unknown as { rows: { workspace_id: string }[] }
  ).rows;
  const workspaceId = row?.workspace_id ?? "";
  const source = "https://github.com/ada/cart";
  await db.insert(projects).values({ workspaceId, id, name: "cart", source, usedAt: new Date() });
}
const startExam = (user: ReturnType<typeof browser>) =>
  user.call("POST", "/api/projects/cart/exams", { scope: { kind: "part", paths: ["cart.js"] } });

test("signs in with GitHub and keeps no access to the account", async () => {
  const ada = browser();
  expect(await ada.session()).toEqual({ live: true, perDay: 2 });
  const { address, back } = await ada.signIn("code-ada");
  expect(address.searchParams.get("scope")).toBeNull();
  expect(back.headers.get("Location")).toBe("/projects");
  expect(back.headers.getSetCookie().join()).toMatch(/viva_session=.*HttpOnly; Secure/i);
  const verifier = exchanges[0]?.code_verifier ?? "";
  expect(createHash("sha256").update(verifier).digest("base64url")).toBe(
    address.searchParams.get("code_challenge"),
  );
  expect(await ada.session()).toEqual({ live: true, perDay: 2, login: "ada", left: 2 });

  const stored = JSON.stringify(await db.select().from(sessions));
  expect(stored).not.toContain(ada.cookies.get("viva_session"));
  expect((await ada.call("POST", "/api/sign-out", {})).status).toBe(204);
  expect(await ada.session()).toEqual({ live: true, perDay: 2 });
  expect(await db.select().from(sessions)).toEqual([]);
});

test("works with whichever callback address is registered at GitHub", async () => {
  const ada = browser();
  const { address, back } = await ada.signIn("code-ada", "/giris/github/donus");
  // Naming one would fail as soon as the registration changes.
  expect(address.searchParams.has("redirect_uri")).toBe(false);
  expect(exchanges[0]).not.toHaveProperty("redirect_uri");
  expect(back.headers.get("Location")).toBe("/projects");
  expect(await ada.session()).toMatchObject({ login: "ada" });
});

test("refuses a sign-in that this browser did not start", async () => {
  const ada = browser();
  await ada.call("GET", "/sign-in/github");
  const forged = await ada.call("GET", "/sign-in/github/callback?code=code-can&state=guessed");
  expect(forged.headers.get("Location")).toBe("/projects?sign-in=failed");
  expect(exchanges).toEqual([]);
  const { back } = await ada.signIn("unknown-code");
  expect(back.headers.get("Location")).toBe("/projects?sign-in=failed");
  expect(await ada.session()).toEqual({ live: true, perDay: 2 });
});

test("an old session no longer lets anybody in", async () => {
  const ada = browser();
  await ada.signIn("code-ada");
  await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1_000) });
  expect(await ada.session()).toEqual({ live: true, perDay: 2 });
});

test("an exam that was started before signing in is still there afterwards", async () => {
  const ada = browser();
  const { id } = (await (
    await ada.call("POST", "/api/exams", { example: "quick-lru" })
  ).json()) as { id: string };
  await ada.signIn("code-ada");
  expect((await ada.call("GET", `/api/exams/${id}`)).status).toBe(200);
  // The same person elsewhere sees it too; the browser keeps nothing after signing out.
  const phone = browser();
  await phone.signIn("code-ada");
  expect((await phone.call("GET", `/api/exams/${id}`)).status).toBe(200);
  await ada.call("POST", "/api/sign-out", {});
  expect((await ada.call("GET", `/api/exams/${id}`)).status).toBe(404);
});

test("own projects need an account, and a folder of the server cannot be one", async () => {
  const ada = browser();
  expect((await ada.call("GET", "/api/projects")).status).toBe(401);
  expect((await ada.call("POST", "/api/projects", { source: "x" })).status).toBe(401);
  await ada.signIn("code-ada");
  const folder = await ada.call("POST", "/api/projects", { source: home });
  expect(folder.status).toBe(422);
  expect(JSON.stringify(await folder.json())).toContain("GitHub linki");
});

test("offers the public repositories that can be opened, only to who signed in", async () => {
  const ada = browser();
  expect((await ada.call("GET", "/api/repos")).status).toBe(401);
  await ada.signIn("code-ada");
  expect(await (await ada.call("GET", "/api/repos")).json()).toEqual([
    {
      name: "cart",
      source: "https://github.com/ada/cart",
      language: "TypeScript",
      pushedAt: "2026-12-20T10:00:00Z",
    },
    { name: "notes", source: "https://github.com/ada/notes" },
  ]);
});

test("nobody sees the projects or the running exam of somebody else", async () => {
  const [ada, can] = [browser(), browser()];
  await ada.signIn("code-ada");
  await can.signIn("code-can");
  await giveProject(ada);
  const started = await startExam(ada);
  expect(started.status).toBe(202);
  const { id } = (await started.json()) as Preparation;
  expect((await ada.call("GET", `/api/exams/${id}`)).status).toBe(202);
  expect((await can.call("GET", `/api/exams/${id}`)).status).toBe(404);
  expect(await (await can.call("GET", "/api/projects")).json()).toEqual([]);
  expect((await startExam(can)).status).toBe(422);
  // One at a time, so that nobody fills the queue.
  const second = await startExam(ada);
  expect(JSON.stringify(await second.json())).toContain("zaten hazırlanıyor");
});

test("takes a project off one person's list and keeps the exams", async () => {
  const [ada, can] = [browser(), browser()];
  for (const [user, code] of [
    [ada, "code-ada"],
    [can, "code-can"],
  ] as const) {
    await user.signIn(code);
    await giveProject(user);
  }
  const { id } = (await (
    await ada.call("POST", "/api/exams", { example: "quick-lru" })
  ).json()) as { id: string };
  const names = async (user: typeof ada) =>
    ((await (await user.call("GET", "/api/projects")).json()) as { name: string }[]).length;
  expect((await browser().call("DELETE", "/api/projects/cart")).status).toBe(401);
  expect((await ada.call("DELETE", "/api/projects/other")).status).toBe(204);
  expect(await names(ada)).toBe(1);
  expect((await ada.call("DELETE", "/api/projects/cart")).status).toBe(204);
  expect([await names(ada), await names(can)]).toEqual([0, 1]);
  expect((await ada.call("GET", `/api/exams/${id}`)).status).toBe(200);
});

test("an exam that never reached the AI does not count, and its failure names no path", async () => {
  const ada = browser();
  await ada.signIn("code-ada");
  await giveProject(ada);
  const { id } = (await (await startExam(ada)).json()) as Preparation;
  expect(await ada.session()).toMatchObject({ left: 1 });
  const view = await vi.waitFor(
    async () => {
      const latest = (await (await ada.call("GET", `/api/exams/${id}`)).json()) as Preparation;
      expect(latest.stage).toBe("failed");
      return latest;
    },
    { timeout: 25_000, interval: 200 },
  );
  expect(view.detail).toBeUndefined();
  expect(JSON.stringify(view)).not.toContain(home);
  await vi.waitFor(async () => expect(await ada.session()).toMatchObject({ left: 2 }));
}, 30_000);

const trace = (...costs: number[]) =>
  ({ steps: costs.map((costUsd) => ({ costUsd })) }) as unknown as Trace;

test("a person's daily limit holds, also after deleting the account", async () => {
  const ada = browser();
  await ada.signIn("code-ada");
  const money = createSpending(db, limits);
  await giveProject(ada);
  await startExam(ada);
  const [{ person } = { person: "" }] = await db.select().from(spending);
  expect(person).not.toContain("ada");
  await money.settle(await money.reserve(person), trace(0.01));
  await expect(money.reserve(person)).rejects.toThrow("2 sözlü hakkın doldu");
  await ada.call("DELETE", "/api/workspace");
  expect(await ada.session()).toEqual({ live: true, perDay: 2 });
  expect(await db.select().from(projects)).toEqual([]);
  await ada.signIn("code-ada");
  expect(await ada.session()).toMatchObject({ left: 0 });
});

test("the site never sets aside more than its budget, even for parallel requests", async () => {
  const money = createSpending(db, { ...limits, dayUsd: 0.15 });
  const people = Array.from({ length: 8 }, (_, index) => `person-${index}`);
  const results = await Promise.allSettled(people.map((person) => money.reserve(person)));
  const granted = results.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
  expect(granted).toHaveLength(3);
  // What an exam did not use is free again.
  await money.settle(granted[0] ?? "", trace(0.004, 0.006));
  await expect(money.reserve("late")).rejects.toThrow("bugünkü AI bütçesi");
  await money.settle(granted[1] ?? "", trace(0.01));
  await money.reserve("late");
  const small = createSpending(db, { ...limits, totalUsd: 0.1 });
  await expect(small.reserve("later")).rejects.toThrow("AI bütçesi bitti");
});

test("an answer without a price keeps the full amount set aside", async () => {
  const money = createSpending(db, limits);
  await money.settle(await money.reserve("ada"), trace(0.01, 0));
  expect((await db.select().from(spending))[0]?.costUsd).toBe(0.05);
});

test("reading an explanation is paid from the same budget but uses up no exam", async () => {
  const money = createSpending(db, { ...limits, dayUsd: 0.06 });
  const reading = await money.reserve("ada", "reading");
  expect(await money.left("ada")).toBe(2);
  await money.reserve("ada");
  await expect(money.reserve("can", "reading")).rejects.toThrow("bugünkü AI bütçesi");
  await money.settle(reading, { steps: [{ costUsd: 0.001 }] });
  expect((await db.select().from(spending)).map(({ costUsd }) => costUsd).sort()).toEqual([
    0.001, 0.05,
  ]);
  const wide = createSpending(db, limits);
  for (let count = 1; count < 30; count++) await wide.reserve("ada", "reading");
  await expect(wide.reserve("ada", "reading")).rejects.toThrow("30 anlatım");
  await wide.reserve("ada");
});

test("sets money aside before an explanation is read, and keeps it when that fails", async () => {
  const ada = browser();
  await ada.signIn("code-ada");
  await giveProject(ada);
  const [{ workspaceId } = { workspaceId: "" }] = await db.select().from(projects);
  const telling: Telling = {
    id: "t1",
    type: "tell",
    aspect: "limit",
    reader: "127.0.0.1:1 (some-model)",
    project: "cart",
    topic: "boundary",
    file: "cart.js",
    question: "Sınır var mı?",
    explanation: "En fazla 10 ürün.",
    points: ["Sınır 10", "Fazlası reddedilir"],
    evidence: [],
  };
  const id = await createExam(db, {
    workspaceId,
    kind: "own",
    title: "cart",
    // The second one was written by a model that is no longer the one in use.
    questions: [telling, { ...telling, id: "t2", reader: "another model" }],
  });
  // What is set aside at the moment the model is called.
  const atCall: number[] = [];
  vi.stubGlobal("fetch", async () => {
    atCall.push(...(await db.select().from(spending)).map(({ costUsd }) => costUsd));
    return Response.json({ error: { message: "bad" } }, { status: 400 });
  });
  for (const question of ["t2", "t1"]) {
    const path = `/api/exams/${id}/answers/${question}`;
    await ada.call("POST", path, { confidence: 2, rationale: "Sınır 10 ürün" });
    expect(await (await ada.call("POST", `${path}/marks`, {})).json()).toEqual({});
  }
  expect(atCall).toEqual([0.01]);
  expect(await db.select().from(spending)).toMatchObject([{ kind: "reading", costUsd: 0.01 }]);
  expect(await ada.session()).toMatchObject({ left: 2 });
});

test("writing a test is paid from the same budget, at most three times a day", async () => {
  const money = createSpending(db, limits);
  for (let count = 0; count < 3; count++) await money.reserve("ada", "test");
  await expect(money.reserve("ada", "test")).rejects.toThrow("3 test");
  await money.reserve("can", "test");
  expect(await money.left("ada")).toBe(2);
  expect((await db.select().from(spending))[0]).toMatchObject({ kind: "test", costUsd: 0.02 });
  const poor = createSpending(db, { ...limits, dayUsd: 0.09 });
  await expect(poor.reserve("eve", "test")).rejects.toThrow("bugünkü AI bütçesi");
});

test("a test that never reached the AI costs nothing, and its failure names no path", async () => {
  const ada = browser();
  await ada.signIn("code-ada");
  await giveProject(ada);
  const [{ workspaceId } = { workspaceId: "" }] = await db.select().from(projects);
  const gap: Prediction = {
    id: "g1",
    project: "cart",
    topic: "boundary",
    file: "cart.js",
    question: "Sınır değişirse testler fark eder mi?",
    diff: [],
    outcome: "survived",
    failingTests: [],
    explanation: "Sınırı deneyen bir test yok.",
    proof: { original: "10", mutated: "11" },
    edit: { file: "cart.js", find: "10", replace: "11" },
    origin: {
      writer: "127.0.0.1:1 (some-model)",
      from: { projectId: "cart", choice: { kind: "part", paths: ["cart.js"] } },
    },
  };
  const id = await createExam(db, { workspaceId, kind: "own", title: "cart", questions: [gap] });
  const path = `/api/exams/${id}/answers/g1`;
  await ada.call("POST", path, { answer: "survived", confidence: 2 });
  expect((await ada.call("POST", `${path}/test`, {})).status).toBe(202);
  await vi.waitFor(async () => {
    const work = (await (await ada.call("GET", `${path}/test`)).json()) as TestWriting;
    expect(work).toMatchObject({ state: "failed" });
    expect(JSON.stringify(work)).toContain("kapalı ortamda çalışmıyor");
    expect(JSON.stringify(work)).not.toContain(home);
  });
  expect(await db.select().from(spending)).toEqual([]);
});

test("virtual machines stay below the monthly limit", async () => {
  const used: (number | undefined)[] = [4 * 60_000, undefined];
  const open = limitMachineTime(
    db,
    async (image) => {
      if (image === "broken") throw new Error("no machine");
      return {
        runCommand: () => Promise.reject(new Error("not used")),
        writeFiles: async () => undefined,
        update: async () => undefined,
        delete: async () => used.shift(),
      };
    },
    70,
  );
  // Each machine may take 30 minutes, so two fit at the same time.
  const results = await Promise.allSettled([open("a"), open("b"), open("c")]);
  const machines = results.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
  expect(machines).toHaveLength(2);
  for (const machine of machines) await machine.delete();
  const minutes = (await db.select().from(machineTime)).map((row) => row.minutes);
  expect(Math.max(...minutes)).toBe(4);
  expect(Math.min(...minutes)).toBeLessThan(1);
  await expect(open("broken")).rejects.toThrow("no machine");
  await open("d");
  await open("e");
  await expect(open("f")).rejects.toThrow("used up");
  // What is older than 30 days no longer counts.
  await db.update(machineTime).set({ startedAt: new Date(Date.now() - 31 * 86_400_000) });
  await open("g");
});
