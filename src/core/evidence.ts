import type { DiffLine } from "./diff-view.ts";

/** Lines copied from the project, on which an answer rests. */
export interface Quote {
  file: string;
  text: string;
}

const MAX_QUOTED_LINES = 15;

/** Where the quote stands. Text that is missing, ambiguous or too long proves nothing. */
export function locateQuote(source: string, text: string): { start: number; end: number } | string {
  const quoted = text.replace(/^\n+|\s+$/g, "");
  const at = quoted === "" ? -1 : source.indexOf(quoted);
  if (at === -1) return "is not in the file; copy it exactly, without line numbers";
  if (source.indexOf(quoted, at + 1) !== -1) return "occurs more than once; include more text";
  const start = source.slice(0, at).split("\n").length;
  const end = start + quoted.split("\n").length - 1;
  if (end - start >= MAX_QUOTED_LINES) return `is longer than ${MAX_QUOTED_LINES} lines`;
  return { start, end };
}

/** The quoted lines with a few unchanged neighbours. */
export function renderQuote(
  source: string,
  { start, end }: { start: number; end: number },
  context = 3,
): DiffLine[] {
  const from = Math.max(1, start - context);
  return source
    .split("\n")
    .slice(from - 1, end + context)
    .map((text, index) => {
      const number = from + index;
      return { kind: number >= start && number <= end ? "quoted" : "same", number, text };
    });
}

/** Digits that are not part of a name; `10_000`, `10.000` and `10,000` are the same number. */
const numbersIn = (text: string): string[] =>
  [...text.matchAll(/(?<![\w.])\d[\d._,]*/g)].map(([match]) => match.replace(/[._,]/g, ""));

/** Numbers an answer states although none of its evidence shows them. */
export function unsupportedNumbers(answer: string, evidence: string[]): string[] {
  const shown = new Set(evidence.flatMap(numbersIn));
  return [...new Set(numbersIn(answer))].filter((number) => !shown.has(number));
}
