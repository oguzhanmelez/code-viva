import { MockLanguageModelV4 } from "ai/test";
import { expect, test } from "vitest";
import { readAnswer } from "../../src/agent/answer-reader.ts";

const question = {
  question: "Dosya yüklerken bir sınır var mı?",
  explanation: "En fazla 10 MB; aşan dosya reddedilir.",
  points: ["Sınır 10 MB", "Aşan dosya reddedilir"],
};
const words = "Sınır  10 MB, aşan dosya da kırpılarak yüklenir.";

/** A model that hands in these marks, or only talks. */
async function read(marks?: unknown[], cost?: number) {
  const model = new MockLanguageModelV4({
    doGenerate: {
      content: marks
        ? [
            {
              type: "tool-call",
              toolCallId: "1",
              toolName: "mark_points",
              input: JSON.stringify({ marks }),
            },
          ]
        : [{ type: "text", text: "Hepsini söylemiş." }],
      finishReason: { unified: marks ? "tool-calls" : "stop", raw: undefined },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 5, text: 5, reasoning: undefined },
      },
      warnings: [],
      ...(cost !== undefined && { providerMetadata: { openrouter: { usage: { cost } } } }),
    },
  });
  return { ...(await readAnswer({ model, question, words, language: "tr" })), model };
}
const reason = "Kırpılır demişsin, oysa dosya reddediliyor.";

test("suggests what was said with the developer's words, and what is missing with a reason", async () => {
  const { marks, costUsd, model } = await read(
    [
      { point: 2, said: false, reason },
      { point: 1, said: true, quote: "“sınır 10 mb”" },
    ],
    0.0004,
  );
  expect(marks).toEqual([
    { said: true, quote: "“sınır 10 mb”" },
    { said: false, reason },
  ]);
  expect(costUsd).toBe(0.0004);
  expect(model.doGenerateCalls).toHaveLength(1);
});

test.each([
  ["words the developer never wrote", "aşan dosya reddedilir"],
  ["no words at all", undefined],
  ["only punctuation", "..."],
])("does not tick a point that rests on %s", async (_name, quote) => {
  const { marks } = await read([
    { point: 1, said: true, quote: "10 MB" },
    { point: 2, said: true, quote },
  ]);
  expect(marks).toEqual([{ said: true, quote: "10 MB" }, { said: false }]);
});

test("leaves out a reason with an invented number", async () => {
  const { marks } = await read([
    { point: 1, said: true, quote: "10 MB" },
    { point: 2, said: false, reason: "Sınır aslında 25 MB." },
  ]);
  expect(marks?.[1]).toEqual({ said: false });
});

test("suggests nothing when the model skips a point or only talks", async () => {
  expect((await read([{ point: 1, said: true, quote: "10 MB" }], 0.001)).marks).toBeUndefined();
  expect(await read()).toMatchObject({ costUsd: 0 });
  expect((await read()).marks).toBeUndefined();
});
