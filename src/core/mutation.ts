/** A small edit to one file. `find` must identify exactly one place in it. */
export interface Mutation {
  file: string;
  find: string;
  replace: string;
}

export type ApplyFailure = "find-not-found" | "find-not-unique" | "no-change";
export type ApplyResult = { ok: true; content: string } | { ok: false; reason: ApplyFailure };

export function applyMutation(source: string, { find, replace }: Mutation): ApplyResult {
  if (find === replace) return { ok: false, reason: "no-change" };
  const at = find === "" ? -1 : source.indexOf(find);
  if (at === -1) return { ok: false, reason: "find-not-found" };
  if (source.indexOf(find, at + 1) !== -1) return { ok: false, reason: "find-not-unique" };
  return { ok: true, content: source.slice(0, at) + replace + source.slice(at + find.length) };
}
