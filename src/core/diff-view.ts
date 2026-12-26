import type { Mutation } from "./mutation.ts";

export interface DiffLine {
  kind: "same" | "removed" | "added" | "quoted";
  /** Line number in the original file; added lines have none. */
  number?: number;
  text: string;
}

/** The edit as a small diff with some unchanged lines around it. */
export function renderMutation(
  source: string,
  { find, replace }: Pick<Mutation, "find" | "replace">,
  context = 12,
): DiffLine[] {
  const at = source.indexOf(find);
  const before = source.split("\n");
  const after = (source.slice(0, at) + replace + source.slice(at + find.length)).split("\n");
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let tail = 0;
  while (
    tail < Math.min(before.length, after.length) - start &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  const end = before.length - tail;
  const same = (from: number, to: number): DiffLine[] =>
    before.slice(from, to).map((text, index) => ({ kind: "same", number: from + index + 1, text }));
  return [
    ...same(Math.max(0, start - context), start),
    ...before
      .slice(start, end)
      .map((text, index): DiffLine => ({ kind: "removed", number: start + index + 1, text })),
    ...after.slice(start, after.length - tail).map((text): DiffLine => ({ kind: "added", text })),
    ...same(end, Math.min(before.length, end + context)),
  ];
}
