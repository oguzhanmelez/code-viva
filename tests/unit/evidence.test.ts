import { expect, test } from "vitest";
import { locateQuote, renderQuote, unsupportedNumbers } from "../../src/core/evidence.ts";

const source = "a\nconst max = 10_000;\nif (n > max) {\n  throw x;\n}\na\n";

test("finds a quote only where it stands exactly once", () => {
  expect(locateQuote(source, "if (n > max) {\n  throw x;\n")).toEqual({ start: 3, end: 4 });
  expect(locateQuote(source, "if (n >= max)")).toContain("not in the file");
  expect(locateQuote(source, "a")).toContain("more than once");
  expect(locateQuote(source, " \n")).toContain("not in the file");
});

test("marks the quoted lines between their neighbours", () => {
  expect(renderQuote(source, { start: 2, end: 2 }, 1)).toEqual([
    { kind: "same", number: 1, text: "a" },
    { kind: "quoted", number: 2, text: "const max = 10_000;" },
    { kind: "same", number: 3, text: "if (n > max) {" },
  ]);
});

test("spots numbers that no evidence shows", () => {
  expect(unsupportedNumbers("En fazla 10.000 satır.", [source])).toEqual([]);
  expect(unsupportedNumbers("Sınır 5 MB, 10.000 satır.", [source])).toEqual(["5"]);
  expect(unsupportedNumbers("`utf8` ve sha256 kullanır.", [source])).toEqual([]);
});
