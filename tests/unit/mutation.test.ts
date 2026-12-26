import { expect, test } from "vitest";
import { applyMutation } from "../../src/core/mutation.ts";

const apply = (source: string, find: string, replace: string) =>
  applyMutation(source, { file: "a.js", find, replace });

test("replaces the single match, treating $ literally", () => {
  expect(apply("a >= b", ">=", "$&")).toEqual({ ok: true, content: "a $& b" });
});

test.each([
  ["a", "x", "y", "find-not-found"],
  ["a", "", "y", "find-not-found"],
  ["a a", "a", "b", "find-not-unique"],
  ["aaa", "aa", "b", "find-not-unique"],
  ["a", "a", "a", "no-change"],
])("rejects %j with find %j", (source, find, replace, reason) => {
  expect(apply(source, find, replace)).toEqual({ ok: false, reason });
});
