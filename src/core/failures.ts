const ESCAPES = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const PATTERNS = [
  /^\s*not ok \d+ - (.+?)(?: # .*)?$/gm, // TAP
  /^\s*✖ (.+?) \([\d.]+m?s\)$/gm, // node:test
  /^\s*✘ (?:\[fail\]: )?(.+)$/gm, // ava
  /^\s*(?:FAIL|×)\s+(\S.* > .+?)(?:\s+\d+m?s)?$/gm, // vitest
  /^\s*● (.+ › .+)$/gm, // jest
  /^FAILED (\S+)/gm, // pytest
  /^\s*--- FAIL: (\S+)/gm, // go
];

/** Names of failing tests, as far as the runner's output reveals them. */
export function parseFailingTests(output: string): string[] {
  const text = output.replace(ESCAPES, "");
  const names = PATTERNS.flatMap((pattern) => [...text.matchAll(pattern)].map((m) => m[1] ?? ""));
  return [...new Set(names.map((name) => name.trim()).filter(Boolean))];
}
