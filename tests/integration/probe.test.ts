import { afterAll, beforeAll, expect, test } from "vitest";
import { createDockerSandbox } from "../../src/core/docker-sandbox.ts";
import { runProbe } from "../../src/core/probe.ts";
import { detectConfig } from "../../src/core/project.ts";
import type { Sandbox } from "../../src/core/sandbox.ts";

const root = "tests/fixtures/js";
let sandbox: Sandbox;
beforeAll(async () => {
  sandbox = await createDockerSandbox(root, await detectConfig(root));
});
afterAll(() => sandbox?.dispose());

const boundary = { file: "cart.js", find: ">= 500", replace: "> 500" };
const probe = (expression: string, file = "probe.mjs") =>
  runProbe(root, sandbox, boundary, {
    file,
    content: `import { shipping } from './cart.js';\nconsole.log('PROBE: ' + ${expression});`,
    command: `node ${file}`,
  });

test("proves a gap in the tests", async () => {
  expect(await probe("shipping(500)")).toEqual({ kind: "differs", original: "0", mutated: "40" });
});

test("does not claim a gap when behaviour is the same", async () => {
  expect(await probe("shipping(499)")).toEqual({ kind: "same", original: "40" });
});

test("rejects probes that are random, broken or overwrite the project", async () => {
  expect((await probe("Math.random()")).kind).toBe("unusable");
  expect((await probe("missing()")).kind).toBe("unusable");
  expect((await probe("shipping(500)", "cart.test.js")).kind).toBe("unusable");
});
