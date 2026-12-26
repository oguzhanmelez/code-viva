import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildContext, readForModel } from "../../src/agent/context.ts";
import { ASKED_ABOUT_TESTS, generateQuestions } from "../../src/agent/question-agent.ts";
import { isTestFile, parseHunks, readGitChange, wholeFiles } from "../../src/core/change.ts";
import type { Sandbox } from "../../src/core/sandbox.ts";

let root: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
const write = (file: string, text: string) => writeFile(join(root, file), text);
// Assembled at runtime so this file never contains a secret-shaped string.
const fakeKey = ["sk", "or", "v1", "a".repeat(40)].join("-");

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "code-viva-agent-"));
  await write("cart.js", "const a = 1;\nconst b = 2;\nconst c = 3;\n");
  await write("cart.test.js", 'import "./cart.js";\n');
  git("init", "-q");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "init");
});
afterEach(() => rm(root, { recursive: true, force: true }));

test("reads changed lines and new files from git, without secret files", async () => {
  await write("cart.js", "const a = 1;\nconst b = 20;\nconst c = 3;\n");
  await write("new.js", "one\ntwo");
  await write(".env", "TOKEN=1");
  const change = await readGitChange(root);
  expect(change.files).toEqual([
    { path: "cart.js", ranges: [{ start: 2, end: 2 }] },
    { path: "new.js", ranges: [{ start: 1, end: 2 }] },
  ]);
  expect(change.diff).toContain("+const b = 20;");
  await expect(readGitChange(root, "--output=x")).rejects.toThrow("Invalid base");
});

test("maps a pure deletion to its neighbouring lines", () => {
  expect(parseHunks("@@ -5,2 +4,0 @@ x\n@@ -9 +8,3 @@")).toEqual([
    { start: 4, end: 5 },
    { start: 8, end: 10 },
  ]);
});

test.each([
  ["test.js", true],
  ["src/a.spec.ts", true],
  ["test_cart.py", true],
  ["cart_test.go", true],
  ["tests/helpers.py", true],
  ["src/latest.js", false],
  ["contest.py", false],
])("isTestFile(%s) is %s", (path, expected) => expect(isTestFile(path)).toBe(expected));

test("shows a model neither secret files nor secrets inside other files", async () => {
  await write(".env", "TOKEN=1");
  await write("cart.js", `const key = "${fakeKey}";\n`);
  await expect(readForModel(root, ".env")).rejects.toThrow("not part of the project");
  const context = await buildContext(root, await readGitChange(root));
  expect(context).toContain("[REDACTED]");
  expect(context).not.toContain(fakeKey);
  expect(context).not.toContain(".env");
  expect(context).toContain('<test_file path="cart.test.js">');
});

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};
const step = (...calls: [toolName: string, input: unknown][]) => ({
  content: calls.map(([toolName, input], index) => ({
    type: "tool-call" as const,
    toolCallId: `${toolName}-${index}`,
    toolName,
    input: JSON.stringify(input),
  })),
  finishReason: { unified: "tool-calls" as const, raw: undefined },
  usage,
  warnings: [],
});
const edit = (find: string, replace: string, file = "cart.js") =>
  ["try_mutation", { file, find, replace, prediction: "survived" }] as [string, unknown];
const probe = (id: string) =>
  ["probe_behaviour", { id, file: "probe.js", content: "x", command: "node probe.js" }] as [
    string,
    unknown,
  ];
const text = {
  topic: "boundary",
  edit: "`b` değeri 2 yerine 9 oluyor.",
  explanation: "Toplam değiştiği için beklenen değer ile hesaplanan değer artık eşit olmaz.",
};

/** Fails whenever `b` is 9, and counts how often project code would have run. */
function fakeSandbox() {
  const runs: string[] = [];
  const sandbox: Sandbox = {
    async run({ command, overlay }) {
      runs.push(overlay?.content ?? "");
      if (command.includes("probe.js")) {
        const output = overlay ? "PROBE: 4\n" : "PROBE: 3\n";
        return { exitCode: 0, timedOut: false, output, durationMs: 1 };
      }
      const failed = overlay?.content.includes("b = 9");
      const output = failed ? `not ok 1 - adds up\n${fakeKey}\n` : "ok 1 - adds up\n";
      return { exitCode: failed ? 1 : 0, timedOut: false, output, durationMs: 1 };
    },
    dispose: async () => undefined,
  };
  return { sandbox, runs };
}

async function generate(
  steps: (ReturnType<typeof step> | typeof silent)[],
  { edits = 1, runs = 0, tells = 0, brief = false, focus = "" } = {},
) {
  const { sandbox, runs: executed } = fakeSandbox();
  const model = new MockLanguageModelV4({ doGenerate: steps });
  const config = { image: "x", install: "", test: "x" };
  const change = await wholeFiles(root, ["cart.js", "cart.test.js"]);
  change.files = change.files.map((file) => ({ ...file, ranges: [{ start: 2, end: 2 }] }));
  const task = { counts: { edits, runs, tells, brief }, ...(focus && { focus }) };
  const options = { model, root, sandbox, config, baselineMs: 1, change, task };
  return { ...(await generateQuestions(options)), executed, model };
}

test("takes the outcome from the sandbox, not from the model's prediction", async () => {
  const { questions, trace, model } = await generate([
    step(edit("b = 2", "b = 9")),
    step(["submit_questions", { questions: [{ id: "m1", ...text }] }]),
  ]);
  expect(questions).toEqual([
    {
      topic: text.topic,
      explanation: text.explanation,
      question: `${text.edit} ${ASKED_ABOUT_TESTS.tr}`,
      mutation: { file: "cart.js", find: "b = 2", replace: "b = 9" },
      outcome: { kind: "caught", failingTests: ["adds up"] },
    },
  ]);
  expect(trace.attempts[0]?.prediction).toBe("survived");
  expect(trace.steps).toHaveLength(2);
  expect(JSON.stringify(model.doGenerateCalls[1]?.prompt)).toContain("[REDACTED]");
  expect(JSON.stringify(model.doGenerateCalls)).not.toContain(fakeKey);
});

test("never runs edits to tests, to unchanged lines or repeated ones", async () => {
  const { questions, trace, executed } = await generate([
    step(
      edit("import", "export", "cart.test.js"),
      edit("a = 1", "a = 9"),
      edit("b = 2", "b = 3"),
      edit("b = 2", "b = 3"),
    ),
    step(["submit_questions", { questions: [{ id: "m3", ...text }] }]),
    step(probe("m3")),
    step(["submit_questions", { questions: [{ id: "m3", ...text }] }]),
  ]);
  const reasons = trace.attempts.map(({ result }) => (result.valid ? "ok" : result.reason));
  expect(reasons).toEqual(["test-file", "outside-change", "ok", "duplicate"]);
  // One edit, executed twice for stability, then a probe: twice original, once edited.
  expect(executed).toHaveLength(5);
  expect(trace.rejectedSubmissions).toEqual([
    "m3: no test noticed it, so call probe_behaviour first.",
  ]);
  expect(questions[0]?.probe).toEqual({ kind: "differs", original: "3", mutated: "4" });
});

test("sends back submissions that are unverified or give the answer away", async () => {
  const leaking = { ...text, edit: "Bu değişince 'adds up' testi kırılıyor." };
  const asking = { ...text, edit: "`b` değeri 9 olursa ne döner?" };
  const { questions, trace } = await generate([
    step(edit("b = 2", "b = 9")),
    step(["submit_questions", { questions: [{ id: "m7", ...text }] }]),
    step(["submit_questions", { questions: [{ id: "m1", ...leaking }] }]),
    step(["submit_questions", { questions: [{ id: "m1", ...asking }] }]),
    step(["submit_questions", { questions: [{ id: "m1", ...text }] }]),
  ]);
  expect(questions).toHaveLength(1);
  expect(trace.rejectedSubmissions).toEqual([
    "m7 is not a valid edit.",
    "m1: the question gives the answer away by naming a test.",
    "m1: describe the edit without a question.",
  ]);
});

test("stops a model that never finishes", async () => {
  const endless = Array.from({ length: 40 }, () => step(["search_code", { text: "const" }]));
  const { questions, trace, model } = await generate(endless);
  expect(questions).toEqual([]);
  expect(trace.steps).toHaveLength(16);
  const offered = model.doGenerateCalls.map((call) => call.tools?.map((item) => item.name));
  expect(offered[0]).toContain("read_file");
  expect(offered[4]).toEqual(["try_mutation"]);
  expect(offered[13]).toEqual(["probe_behaviour", "submit_questions"]);
});

const silent = {
  content: [{ type: "reasoning" as const, text: "Hmm, let me think again" }],
  finishReason: { unified: "length" as const, raw: undefined },
  usage,
  warnings: [],
};

test("reminds a model that used a whole step for thinking", async () => {
  const { questions, trace, model } = await generate([
    step(edit("b = 2", "b = 9")),
    silent,
    step(["submit_questions", { questions: [{ id: "m1", ...text }] }]),
  ]);
  expect(questions).toHaveLength(1);
  expect(trace.steps.map(({ finishReason }) => finishReason)).toEqual([
    "tool-calls",
    "length",
    "tool-calls",
  ]);
  const last = JSON.stringify(model.doGenerateCalls[2]?.prompt);
  expect(last).toContain("You stopped before handing in everything");
  expect(last).toContain("try_mutation"); // It still knows what it tried.
  expect(last).not.toContain("let me think again");
});

test("gives up on a model that keeps only thinking", async () => {
  const { questions, trace } = await generate(Array.from({ length: 9 }, () => silent));
  expect(questions).toEqual([]);
  expect(trace.steps).toHaveLength(3);
});

test("stops as soon as the shared budget is spent", async () => {
  const { sandbox } = fakeSandbox();
  const search = step(["search_code", { text: "const" }]);
  const billed = { ...search, providerMetadata: { openrouter: { usage: { cost: 0.02 } } } };
  const model = new MockLanguageModelV4({ doGenerate: Array.from({ length: 9 }, () => billed) });
  const config = { image: "x", install: "", test: "x" };
  const change = await wholeFiles(root, ["cart.js"]);
  const budget = { remainingUsd: 0.03 };
  const task = { counts: { edits: 1, runs: 0, tells: 0, brief: false } };
  const shared = { model, root, sandbox, config, baselineMs: 1, change, task, budget };
  const { trace } = await generateQuestions(shared);
  expect(trace.steps).toHaveLength(2);
  expect(budget.remainingUsd).toBeLessThanOrEqual(0);
});

const tellQuestion = (fields: object = {}) => ({
  topic: "boundary",
  aspect: "choice",
  question: "Sepete istediğimiz kadar ürün mü koyuyoruz, yoksa bir sınır mı var?",
  explanation: "Sınır `b` değerinden gelir ve 2 olarak ayarlanmıştır; aşınca hata olur.",
  points: ["Sınır 2", "Değer sabittir"],
  evidence: [{ file: "cart.js", text: "const b = 2;" }],
  ...fields,
});
const tell = (...questions: object[]) =>
  ["submit_tell_questions", { questions }] as [string, unknown];
const generateBoth = (steps: ReturnType<typeof step>[]) =>
  generate(
    [
      step(edit("b = 2", "b = 9")),
      step(["submit_questions", { questions: [{ id: "m1", ...text }] }]),
      ...steps,
    ],
    { tells: 1 },
  );

test("accepts an explanation only when real lines of the change back it", async () => {
  const { tells, questions, trace } = await generateBoth([
    step(tell(tellQuestion({ evidence: [{ file: "cart.js", text: "const b = 20;" }] }))),
    step(tell(tellQuestion({ evidence: [{ file: "cart.js", text: "const a = 1;" }] }))),
    step(tell(tellQuestion({ points: ["Sınır 500", "Değer sabittir"] }))),
    step(tell(tellQuestion())),
  ]);
  expect(questions).toHaveLength(1);
  expect(tells).toEqual([tellQuestion()]);
  const reasons = trace.rejectedSubmissions.join("\n");
  expect(reasons).toContain("not in the file");
  expect(reasons).toContain("part of the change");
  expect(reasons).toContain("does not show 500");
});

test("never quotes a secret file", async () => {
  await write("server.pem", "LIMIT=2");
  const { tells, trace } = await generateBoth([
    step(tell(tellQuestion({ evidence: [{ file: "server.pem", text: "LIMIT=2" }] }))),
    step(tell(tellQuestion())),
  ]);
  expect(trace.rejectedSubmissions[0]).toContain("not in the file");
  expect(tells).toHaveLength(1);
});

test("asks how the product was built, in words anyone understands", async () => {
  const { tells, trace } = await generateBoth([
    step(tell(tellQuestion({ aspect: "limit" }))),
    step(tell(tellQuestion({ question: "maxItems değeri sabit mi, yoksa ayarlanıyor mu?" }))),
    step(tell(tellQuestion({ question: "Sepette bir ürün sınırı mı var acaba?" }))),
    step(tell(tellQuestion())),
  ]);
  expect(trace.rejectedSubmissions).toEqual([
    'At least 1 must have the aspect "choice".',
    "Question 1: a choice question uses everyday words, without names from the code.",
    "Question 1: a choice question names both ways: '... mı, yoksa ... mı?'",
  ]);
  expect(tells).toEqual([tellQuestion()]);
});

test("insists on how a list is fetched and asks that first", async () => {
  const line = "const b = 2; db.item.findMany({ take: 10 });";
  await write("cart.js", `\n${line}\n`);
  const paging = tellQuestion({
    question: "Ürünler sayfa sayfa mı geliyor, yoksa hepsi birden mi?",
    explanation: "Ürünler sayfa sayfa gelir; tek istekte en çok 10 ürün döner.",
    points: ["Sayfa sayfa gelir", "Bir sayfada 10 ürün vardır"],
    evidence: [{ file: "cart.js", text: line }],
  });
  const { tells, trace, model } = await generate(
    [step(tell(tellQuestion(), tellQuestion())), step(tell(tellQuestion(), paging))],
    { edits: 0, tells: 2 },
  );
  expect(trace.rejectedSubmissions).toEqual([
    expect.stringContaining(
      "page by page, or all at once? Quote the line that decides it: cart.js:2",
    ),
  ]);
  expect(tells).toEqual([paging, tellQuestion()]);
  expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain("page by page or all at once");
});

test("shows a program next to an answer only when it ran and printed something", async () => {
  const check = { file: "probe.js", content: "console.log(3)", command: "node probe.js" };
  const { tells, trace } = await generateBoth([
    step(
      ["check_claim", check],
      ["check_claim", { ...check, file: "silent.js", command: "node silent.js" }],
    ),
    step(tell(tellQuestion({ check: "c2" }))),
    step(tell(tellQuestion({ check: "c1", points: ["Toplam 3", "Değer sabittir"] }))),
  ]);
  expect(trace.rejectedSubmissions).toEqual(["Question 1: c2 did not show anything."]);
  expect(tells[0]?.check).toEqual({ program: "console.log(3)", output: "3" });
});

test("asks for a mix of outcomes when the valid edits allow one", async () => {
  const submit = (...ids: string[]): [string, unknown] => [
    "submit_questions",
    { questions: ids.map((id) => ({ id, ...text })) },
  ];
  const caught = ["b = 9", "b = 91"].map((replace) => edit("b = 2", replace));
  const { questions, trace } = await generate(
    [
      step(...caught, edit("b = 2", "b = 3")),
      step(probe("m3")),
      step(submit("m1", "m2")),
      step(submit("m1", "m3")),
    ],
    { edits: 2 },
  );
  expect(trace.rejectedSubmissions).toEqual(['Use at most 1 edits with the outcome "caught".']);
  expect(questions.map((question) => question.outcome.kind)).toEqual(["caught", "survived"]);
});

const check: [string, unknown] = [
  "check_claim",
  { file: "probe.js", content: "console.log(a + b)", command: "node probe.js" },
];
const runQuestion = (fields: object = {}) => ({
  check: "c1",
  topic: "data-flow",
  question: "İki değer toplanınca ne elde ediliyor?",
  options: [
    { label: "Üç", output: "3" },
    { label: "Dört", output: "4" },
    { label: "Hata", output: "error" },
  ],
  explanation: "Değerler sırayla okunur ve toplanır, sonuç `b` değerine göre belirlenir.",
  evidence: [{ file: "cart.js", text: "const b = 2;" }],
  ...fields,
});
const submitRun = (question: object): [string, unknown] => [
  "submit_run_questions",
  { questions: [question] },
];

test("lets the program's real output decide which option is right", async () => {
  const only = { edits: 0, runs: 1 };
  const wrong = [
    { label: "Dört", output: "4" },
    { label: "Beş", output: "5" },
    { label: "Hata", output: "error" },
  ];
  const { runs, trace } = await generate(
    [
      step(check),
      step(submitRun(runQuestion({ options: wrong }))),
      step(submitRun(runQuestion({ check: "c9" }))),
      step(submitRun(runQuestion({ options: wrong.map((o) => ({ ...o, output: "3" })) }))),
      step(submitRun(runQuestion({ question: "Üç elde edilir, değil mi acaba?" }))),
      step(submitRun(runQuestion())),
    ],
    only,
  );
  expect(runs).toMatchObject([{ options: ["Üç", "Dört", "Hata"], correctOption: 0, output: "3" }]);
  const reasons = trace.rejectedSubmissions.join("\n");
  expect(reasons).toContain("no option has the real output of c1");
  expect(reasons).toContain("c9 did not show anything");
  expect(reasons).toContain("different labels and outputs");
  expect(reasons).toContain("gives the answer away");
});

test("writes a reference sheet only from lines that exist", async () => {
  const entry = (text: string) => ({
    aspect: "how",
    question: "Toplam nasıl hesaplanıyor?",
    answer: "İki sabit değer okunur ve toplanır; başka bir kaynak kullanılmaz.",
    evidence: [{ file: "cart.js", text }],
  });
  const sheet = (text: string): [string, unknown] => [
    "submit_brief",
    { entries: [entry(text), entry(text), entry(text)] },
  ];
  const { brief, trace, model } = await generate(
    [step(sheet("const z = 2;")), step(sheet("const b = 2;"))],
    { edits: 0, brief: true, tells: 0, runs: 0, focus: "toplam" },
  );
  expect(brief).toHaveLength(3);
  expect(trace.rejectedSubmissions[0]).toContain("not in the file");
  expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain("toplam");
});

test("does not ask about the same situation twice", async () => {
  const submit = (id: string) => step(["submit_questions", { questions: [{ id, ...text }] }]);
  const { questions, trace } = await generate(
    [
      step(check),
      step(["submit_run_questions", { questions: [runQuestion()] }]),
      step(edit("b = 2", "b = 3"), edit("b = 2", "b = 9")),
      step(probe("m1")),
      submit("m1"),
      submit("m2"),
    ],
    { runs: 1 },
  );
  expect(trace.rejectedSubmissions).toEqual([
    "m1: a run question already shows this. Choose another edit.",
  ]);
  expect(questions.map(({ mutation }) => mutation.replace)).toEqual(["b = 9"]);
});
