import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

function decide(tool_name: string, tool_input: Record<string, string>): string {
  const result = spawnSync("node", [".claude/hooks/guard-secrets.mjs"], {
    input: JSON.stringify({ tool_name, tool_input, cwd: process.cwd() }),
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.includes('"deny"') ? "deny" : "allow";
}
// Assembled at runtime so this file never contains a secret-shaped string.
const fakeKey = ["sk", "or", "v1", "a".repeat(40)].join("-");

test.each([
  ["Bash", { command: "cat .env" }],
  ["Bash", { command: "cp .env /tmp/x" }],
  ["Bash", { command: "grep KEY ./.env.local" }],
  ["Bash", { command: "cat<.env" }],
  ["Read", { file_path: "/repo/.env" }],
  ["Write", { file_path: "/repo/a.ts", content: `const k = "${fakeKey}"` }],
  ["Edit", { file_path: "/repo/a.ts", new_string: fakeKey }],
])("blocks %s %o", (tool, input) => {
  expect(decide(tool, input)).toBe("deny");
});

test.each([
  ["Bash", { command: "cat .env.example" }],
  ["Bash", { command: "node --env-file=.env src/cli.ts" }],
  ["Bash", { command: "echo process.env" }],
  ["Read", { file_path: "/repo/src/environment.ts" }],
  ["Write", { file_path: "/repo/.env.example", content: "OPENROUTER_API_KEY=" }],
])("allows %s %o", (tool, input) => {
  expect(decide(tool, input)).toBe("allow");
});

test("blocks unreadable input", () => {
  const result = spawnSync("node", [".claude/hooks/guard-secrets.mjs"], {
    input: "nope",
    encoding: "utf8",
  });
  expect(result.stdout).toContain('"deny"');
});
