// The whole connector with real processes, git and Docker. Only the model is fake.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const MAIN = resolve("src/connector/main.ts");
const FILE = "cart.js";
const EDITS = [
  { find: ">= 500", replace: "> 500", prediction: "survived" },
  { find: "? 0 :", replace: "? 1 :", prediction: "caught" },
];
const explanation = "Değer değiştiği için hesaplanan sonuç beklenen sonuçtan farklı çıkar.";

/** What the fake model does in each of its answers. */
const SCRIPT: [tool: string, input: unknown][][] = [
  EDITS.map((edit) => ["try_mutation", { file: FILE, ...edit }]),
  [
    [
      "probe_behaviour",
      {
        id: "m1",
        file: "probe.mjs",
        content: 'import { shipping } from "./cart.js";\nconsole.log("PROBE: " + shipping(500));',
        command: "node probe.mjs",
      },
    ],
  ],
  [
    [
      "submit_questions",
      {
        questions: [
          {
            id: "m1",
            topic: "boundary",
            edit: "Sınır artık 500 değerini kapsamıyor.",
            explanation,
          },
        ],
      },
    ],
  ],
  [
    [
      "check_claim",
      {
        file: "claim.mjs",
        content:
          'import { shipping } from "./cart.js";\nconsole.log("PROBE: " + shipping(499) + " " + shipping(500));',
        command: "node claim.mjs",
      },
    ],
  ],
  [
    [
      "submit_run_questions",
      {
        questions: [
          {
            check: "c1",
            topic: "boundary",
            question: "Sepet 499 ve 500 olunca kargo ne tutar?",
            options: [
              { label: "İkisinde de 40", output: "40 40" },
              { label: "Önce 40, sonra ücretsiz", output: "40 0" },
              { label: "İkisi de ücretsiz", output: "0 0" },
            ],
            explanation: "Koşul 500 değerini de kapsadığı için kargo tam orada ücretsiz oluyor.",
            evidence: [{ file: FILE, text: ">= 500" }],
          },
        ],
      },
    ],
  ],
  [
    [
      "submit_tell_questions",
      {
        questions: [
          {
            topic: "boundary",
            aspect: "choice",
            question: "Kargo her siparişte mi alınıyor, yoksa bir tutardan sonra ücretsiz mi?",
            explanation: "Sepet 500 ve üzerindeyse kargo ücretsizdir, altındaysa 40 alınır.",
            points: ["Sınır 500 ve buna dahil", "Altında 40 alınır"],
            evidence: [{ file: FILE, text: ">= 500" }],
            check: "c1",
          },
        ],
      },
    ],
  ],
  [
    [
      "submit_brief",
      {
        entries: ["how", "limit", "why"].map((aspect) => ({
          aspect,
          question: "Kargo ücreti nasıl hesaplanıyor?",
          answer: "Sepet 500 ve üzerindeyse kargo ücretsizdir, altındaysa 40 alınır.",
          evidence: [{ file: FILE, text: "return total >= 500 ? 0 : 40;" }],
        })),
      },
    ],
  ],
];

const newTest = (expected: number) => ({
  file: "shipping-limit.test.js",
  content: `import assert from "node:assert/strict";
import test from "node:test";
import { shipping } from "./cart.js";

test("shipping is free at the limit", () => assert.equal(shipping(500), ${expected}));
`,
});
/** When it is asked for a test: first a wrong one, then one that works. */
const TEST_SCRIPT: typeof SCRIPT = [[["try_test", newTest(40)]], [["try_test", newTest(0)]]];

let folder: string;
let project: string;
let model: Server;
let env: Record<string, string>;
const requests: string[] = [];
let examined: string;
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    cwd: project,
  });
const viva = (args: string[], input = "") =>
  spawnSync(process.execPath, [MAIN, ...args], {
    cwd: project,
    env,
    input,
    encoding: "utf8",
    timeout: 30_000,
  });

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "code-viva-connector-"));
  project = join(folder, "cart");
  await cp("tests/fixtures/js", project, { recursive: true });
  const source = await readFile(join(project, FILE), "utf8");
  git("init", "-q", "-b", "main");
  await writeFile(join(project, FILE), source.replace("500", "400"));
  git("add", ".");
  git("commit", "-qm", "init");
  await writeFile(join(project, FILE), source);

  model = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    requests.push(body);
    const { messages, tools } = JSON.parse(body) as {
      messages: { role: string }[];
      tools: { function: { name: string } }[];
    };
    const turn = messages.filter(({ role }) => role === "assistant").length;
    const writing = tools.some((tool) => tool.function.name === "try_test");
    const toolCalls = ((writing ? TEST_SCRIPT : SCRIPT)[turn] ?? []).map(
      ([name, input], index) => ({
        id: `call-${turn}-${index}`,
        type: "function",
        function: { name, arguments: JSON.stringify(input) },
      }),
    );
    response.setHeader("Content-Type", "application/json");
    response.end(
      JSON.stringify({
        id: "x",
        object: "chat.completion",
        created: 0,
        model: "fake",
        choices: [
          {
            index: 0,
            finish_reason: "tool_calls",
            message: { role: "assistant", content: null, tool_calls: toolCalls },
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
  });
  await new Promise<void>((done) => model.listen(0, "127.0.0.1", done));
  env = {
    // The model that stands in for the real one writes Turkish.
    VIVA_LANG: "tr",
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    VIVA_HOME: join(folder, "home"),
    VIVA_PORT: "4687",
    VIVA_MODEL: "fake",
    VIVA_MODEL_URL: `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1`,
  };
});
afterAll(async () => {
  viva(["stop"]);
  model.close();
  await rm(folder, { recursive: true, force: true });
});

test("takes a developer from a local change to a proven result over MCP", async () => {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [MAIN, "mcp"], cwd: project, env }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const { content } = await client.callTool({ name, arguments: args });
    return JSON.parse((content as { text: string }[])[0]?.text ?? "");
  };
  try {
    const { exam_id, files } = await call("start_viva");
    expect(files).toEqual([FILE]);
    examined = exam_id;
    const outcomes: string[] = [];
    for (;;) {
      const next = await call("next_question", { exam_id });
      if (next.status === "preparing") continue;
      if (next.status === "finished") {
        expect(next).toMatchObject({ correct: 2, total: 2, fully_explained: 0, to_explain: 1 });
        break;
      }
      const { question_id } = next;
      if (next.answer_with) {
        const words = { exam_id, question_id, confidence: 2, rationale: "500 üstü ücretsiz" };
        const told = await call("submit_answer", words);
        expect(told.evidence[0].lines).toContain(">= 500");
        expect(told.check.output).toBe("40 0");
        await call("rate_explanation", { exam_id, question_id, mentioned: "some" });
        continue;
      }
      if (next.options) {
        // The options come in a different order every time.
        const right = (next.options as string[]).findIndex((o) => o.endsWith("sonra ücretsiz")) + 1;
        const chosen = await call("submit_answer", {
          exam_id,
          question_id,
          option: right,
          confidence: 3,
        });
        expect(chosen).toMatchObject({ correct: true, right_option: right, output: "40 0" });
        continue;
      }
      const answer = { exam_id, question_id, answer: "survived", confidence: 3 };
      const result = await call("submit_answer", answer);
      outcomes.push(result.outcome);
      if (result.outcome === "survived") {
        expect(result.proof).toEqual({ original: "0", mutated: "40" });
      }
    }
    expect(outcomes).toEqual(["survived"]);
    expect(await call("get_weak_topics")).toMatchObject({
      answers: 2,
      topics: [{ topic: "boundary", correct: 2, total: 2 }],
      could_not_explain: ["Kargo her siparişte mi alınıyor, yoksa bir tutardan sonra ücretsiz mi?"],
    });
  } finally {
    await client.close();
  }
  // The model saw the change, but never a finding it did not earn through the sandbox.
  expect(requests[0]).toContain("cart.js");
  expect(requests).toHaveLength(SCRIPT.length);
});

test("writes the test for a gap only when asked, and leaves the project alone", async () => {
  const { token } = JSON.parse(await readFile(join(folder, "home", "settings.json"), "utf8"));
  const call = async (method: string, path: string) =>
    (
      await fetch(`http://localhost:4687/api${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        ...(method === "POST" && { body: "{}" }),
      })
    ).json();
  const exam = await call("GET", `/exams/${examined}`);
  const gap = exam.questions.find((q: { reveal: { proof?: unknown } }) => q.reveal.proof);
  const path = `/exams/${examined}/answers/${gap.id}/test`;
  const before = requests.length;
  expect(await call("GET", path)).toEqual({ state: "none" });
  expect(requests).toHaveLength(before);

  const status = git("status", "--porcelain").toString();
  expect(await call("POST", path)).toEqual({ state: "writing" });
  const done = await vi.waitFor(
    async () => {
      const work = await call("GET", path);
      expect(work.state).not.toBe("writing");
      return work;
    },
    { timeout: 100_000, interval: 500 },
  );
  expect(done).toEqual({
    state: "done",
    test: { ...newTest(0), failingTests: ["shipping is free at the limit"] },
  });
  expect(requests).toHaveLength(before + 2);
  expect(requests.at(-1)).toContain("fails-on-the-real-code");
  expect(git("status", "--porcelain").toString()).toBe(status);
  // It is kept, so asking again costs nothing.
  expect((await call("POST", path)).state).toBe("done");
  expect(requests).toHaveLength(before + 2);
});

test("reminds before a push only when the code was not examined, and never blocks", async () => {
  const hook = (command: string) =>
    viva(["hook"], JSON.stringify({ cwd: project, tool_input: { command } }));
  git("commit", "-qam", "examined");
  expect(hook("git push").stdout).toBe("");

  const source = await readFile(join(project, FILE), "utf8");
  await writeFile(join(project, FILE), source.replace("40", "45"));
  git("commit", "-qam", "not examined");
  const { stdout, status } = hook("git push origin main");
  expect(status).toBe(0);
  const output = JSON.parse(stdout);
  expect(output.systemMessage).toContain(FILE);
  expect(output.hookSpecificOutput.permissionDecision).toBeUndefined();
  expect(hook("git status").stdout).toBe("");
  expect(viva(["hook"], "not json").status).toBe(0);
});

test("still examines a project whose tests fail, and says what is missing", async () => {
  const source = await readFile(join(project, FILE), "utf8");
  await writeFile(join(project, FILE), `${source}export const extra = 1;\n`);
  await writeFile(join(project, "cart.test.js"), "throw new Error('broken');\n");
  const before = requests.length;
  // Not the synchronous helper: the fake model has to answer from this process.
  const command = spawn(process.execPath, [MAIN, "--no-open"], { cwd: project, env });
  await once(command, "close");
  // No question may promise a test result here, so the model gets no way to edit the code.
  const { tools } = JSON.parse(requests[before] ?? "{}") as {
    tools: { function: { name: string } }[];
  };
  const names = tools.map((tool) => tool.function.name);
  expect(names).toContain("check_claim");
  expect(names).not.toContain("try_mutation");
});

test("can be stopped and started again at once", () => {
  expect(viva(["open", "--no-open"]).status).toBe(0);
  expect(viva(["stop"]).stdout).toContain("Kapatıldı");
  expect(viva(["stop"]).stdout).toContain("Zaten kapalı");
  expect(viva(["open", "--no-open"]).stdout).toContain("localhost:4687");
});

test("a waiting command does not bring a stopped server back", async () => {
  viva(["stop"]);
  // An address outside this computer needs consent first, so the command waits.
  const waiting = spawn(process.execPath, [MAIN, "--no-open"], {
    cwd: project,
    env: { ...env, VIVA_MODEL_URL: "https://model.invalid/v1" },
  });
  let output = "";
  let errors = "";
  waiting.stderr.on("data", (chunk) => {
    errors += chunk;
  });
  const ended = once(waiting, "close");
  await new Promise<void>((done) => {
    waiting.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.includes("iznini bekliyor")) done();
    });
    waiting.on("close", () => done());
  });
  expect(output).toContain("iznini bekliyor");
  expect(viva(["stop"]).stdout).toContain("Kapatıldı");
  expect((await ended)[0]).toBe(1);
  expect(errors).toContain("Yerel sunucu kapandı");
  expect(viva(["stop"]).stdout).toContain("Zaten kapalı");
});
