import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createDockerSandbox } from "../../src/core/docker-sandbox.ts";
import type { Mutation } from "../../src/core/mutation.ts";
import { detectConfig, type ProjectConfig } from "../../src/core/project.ts";
import type { Sandbox } from "../../src/core/sandbox.ts";
import { verifyBaseline, verifyMutation } from "../../src/core/verify.ts";

// The same four mutations in every language, with outcomes known in advance.
const languages = [
  { name: "js", file: "cart.js", free: "? 0 :", failing: "ships large carts for free" },
  {
    name: "python",
    file: "cart.py",
    free: "return 0",
    failing: "test_cart.py::test_large_cart_is_free",
  },
  { name: "go", file: "cart.go", free: "return 0", failing: "TestLargeCartIsFree" },
];

describe.concurrent.each(languages)("$name", ({ name, file, free, failing }) => {
  const root = `tests/fixtures/${name}`;
  let config: ProjectConfig;
  let sandbox: Sandbox;
  let baselineMs = 0;

  beforeAll(async () => {
    config = await detectConfig(root);
    sandbox = await createDockerSandbox(root, config);
    const baseline = await verifyBaseline(sandbox, config);
    if (!baseline.ok) throw new Error(`${baseline.reason}\n${baseline.output}`);
    baselineMs = baseline.durationMs;
  });
  afterAll(() => sandbox?.dispose());

  const verify = (find: string, replace: string) => {
    const mutation: Mutation = { file, find, replace };
    return verifyMutation(root, sandbox, config, mutation, baselineMs);
  };

  test("names the test that catches a mutation", async () => {
    expect(await verify(free, free.replace("0", "1"))).toMatchObject({
      valid: true,
      runs: 2,
      outcome: { kind: "caught", failingTests: [failing] },
    });
  });

  test("notices that no test covers the boundary", async () => {
    expect(await verify(">= 500", "> 500")).toMatchObject({ outcome: { kind: "survived" } });
  });

  test("recognises an endless loop", async () => {
    expect(await verify("n -= 1", "n -= 0")).toMatchObject({ outcome: { kind: "hangs" } });
  });

  test("rejects a mutation that does not compile", async () => {
    expect(await verify(">= 500", ">= = 500")).toEqual({
      valid: false,
      reason: "does-not-compile",
    });
  });
});
