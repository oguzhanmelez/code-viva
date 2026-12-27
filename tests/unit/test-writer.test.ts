import { MockLanguageModelV4 } from "ai/test";
import { expect, test } from "vitest";
import { writeGapTest } from "../../src/agent/test-writer.ts";
import type { Sandbox } from "../../src/core/sandbox.ts";

/** Free shipping is only noticed by a test that mentions 500, and only on the edited code. */
const sandbox: Sandbox = {
  run: async ({ command, overlay }) => {
    const wrong = command.includes("WRONG");
    const failed = wrong || (overlay !== undefined && command.includes("500"));
    const output = failed ? "not ok 1 - free at 500\n" : "ok 1\n";
    return { exitCode: failed ? 1 : 0, timedOut: false, output, durationMs: 1 };
  },
  dispose: async () => undefined,
};

const answer = (cost: number | undefined, contents: string[]) => ({
  content: contents.length
    ? contents.map((content, index) => ({
        type: "tool-call" as const,
        toolCallId: `${index}`,
        toolName: "try_test",
        input: JSON.stringify({ file: "limit.test.js", content }),
      }))
    : [{ type: "text" as const, text: "Test hazır, çalışıyor." }],
  finishReason: {
    unified: contents.length ? ("tool-calls" as const) : ("stop" as const),
    raw: undefined,
  },
  usage: {
    inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 5, text: 5, reasoning: undefined },
  },
  warnings: [],
  ...(cost !== undefined && { providerMetadata: { openrouter: { usage: { cost } } } }),
});

async function write(...answers: ReturnType<typeof answer>[]) {
  const model = new MockLanguageModelV4({ doGenerate: answers });
  const costs: number[] = [];
  const written = await writeGapTest({
    model,
    root: "tests/fixtures/js",
    sandbox,
    config: { image: "", install: "", test: "node --test" },
    baselineMs: 1,
    gap: {
      mutation: { file: "cart.js", find: ">= 500", replace: "> 500" },
      proof: { original: "0", mutated: "40" },
      explanation: "500 artık ücretsiz değil.",
    },
    onCost: (cost) => costs.push(cost),
  });
  return { written, costs, calls: model.doGenerateCalls };
}

test("goes on until a test really notices the edit", async () => {
  const { written, costs, calls } = await write(
    answer(0.001, ["WRONG"]),
    answer(0.002, ["shipping(100)"]),
    answer(undefined, ["shipping(500)"]),
  );
  expect(written).toEqual({
    file: "limit.test.js",
    content: "shipping(500)",
    failingTests: ["free at 500"],
  });
  expect(costs).toEqual([0.001, 0.002, 0]);
  expect(JSON.stringify(calls[1]?.prompt)).toContain("fails-on-the-real-code");
  expect(JSON.stringify(calls[2]?.prompt)).toContain("misses-the-edit");
  // The gap, the code and the tests that exist are all it needs to begin.
  const first = JSON.stringify(calls[0]?.prompt);
  for (const part of ["cart.test.js", "> 500", "a_program_printed"]) expect(first).toContain(part);
});

test("does not take the model's word for it, and reminds it once", async () => {
  const talk = await write(answer(0.001, []), answer(0.001, []), answer(0.001, []));
  expect(talk.written).toBeUndefined();
  expect(talk.calls).toHaveLength(2);
  const reminded = await write(answer(0.001, []), answer(0.001, ["shipping(500)"]));
  expect(reminded.written?.content).toBe("shipping(500)");
});

test("stops after four tries and when the money is used up", async () => {
  const wrong = (cost: number) => answer(cost, ["WRONG"]);
  const many = await write(...Array.from({ length: 6 }, () => wrong(0.001)));
  expect(many.written).toBeUndefined();
  expect(many.calls).toHaveLength(4);
  expect((await write(wrong(0.03), wrong(0.001))).calls).toHaveLength(1);
});
