import { expect, test } from "vitest";
import { dedent, tokenize } from "../../web/src/code.ts";

const kinds = (line: string, file: string) =>
  tokenize(line, file)
    .filter((token) => token.kind !== "plain")
    .map((token) => [token.kind, token.text]);

test("colours code without changing it", () => {
  const line = `const url = "http://x"; // if done`;
  expect(
    tokenize(line, "a.js")
      .map((token) => token.text)
      .join(""),
  ).toBe(line);
  expect(kinds(line, "a.js")).toEqual([
    ["keyword", "const"],
    ["string", `"http://x"`],
    ["comment", "// if done"],
  ]);
  expect(kinds("this.#cache = 1", "a.js")).toEqual([["keyword", "this"]]);
  expect(kinds("x = 1  # for y", "a.py")).toEqual([["comment", "# for y"]]);
});

test("removes only the indentation all lines share", () => {
  const lines = ["\t\tif x {", "", "\t\t\ty"].map((text) => ({ kind: "same" as const, text }));
  expect(dedent(lines).map((line) => line.text)).toEqual(["if x {", "", "\ty"]);
});
