import { afterAll, beforeAll, expect, test } from "vitest";
import { createDockerSandbox } from "../../src/core/docker-sandbox.ts";
import { verifyNewTest } from "../../src/core/gap-test.ts";
import { detectConfig, type ProjectConfig } from "../../src/core/project.ts";
import type { Sandbox } from "../../src/core/sandbox.ts";

const root = "tests/fixtures/js";
let sandbox: Sandbox;
let config: ProjectConfig;
beforeAll(async () => {
  config = await detectConfig(root);
  sandbox = await createDockerSandbox(root, config);
});
afterAll(() => sandbox?.dispose());

const boundary = { file: "cart.js", find: ">= 500", replace: "> 500" };
const attempt = (assertion: string, file = "limit's.test.js") =>
  verifyNewTest(
    root,
    sandbox,
    config,
    boundary,
    {
      file,
      content: `import assert from "node:assert/strict";
import test from "node:test";
import { shipping } from "./cart.js";
test("it's free at the limit", () => { ${assertion} });
`,
    },
    1_000,
  );

test("accepts a test that passes on the real code and fails on the edit", async () => {
  expect(await attempt("assert.equal(shipping(500), 0)")).toEqual({
    valid: true,
    failingTests: ["it's free at the limit"],
  });
});

test.each([
  ["is wrong about the real code", "assert.equal(shipping(500), 40)", "fails-on-the-real-code"],
  ["does not reach the edit", "assert.equal(shipping(100), 40)", "misses-the-edit"],
  ["never ends", "while (true) {}", "never-ends"],
])("refuses a test that %s", async (_name, assertion, reason) => {
  expect(await attempt(assertion)).toMatchObject({ valid: false, reason });
});

test.each(["cart.test.js", "cart.js", "../out.test.js", "/tmp/out.test.js", "notes.js"])(
  "only accepts a new test file inside the project, not %s",
  async (file) => {
    expect(await attempt("assert.equal(shipping(500), 0)", file)).toEqual({
      valid: false,
      reason: "not-a-new-test-file",
    });
  },
);
