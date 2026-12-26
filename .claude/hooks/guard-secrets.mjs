// PreToolUse hook: keeps agents away from .env and stops commits that contain secrets.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { SECRET_PATTERN as SECRET } from "../../src/core/secrets.ts";

const ENV_FILE = /(^|[\s/"'=<>(])\.env(?!\.example)(\.[\w-]+)?(?=$|[\s"';|&<>)])/;

function deny(reason) {
  const hookSpecificOutput = {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: reason,
  };
  console.log(JSON.stringify({ hookSpecificOutput }));
  process.exit(0);
}

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  deny("Secret guard could not read its input.");
}

const { tool_name: tool, tool_input: args = {}, cwd } = input;
if (tool === "Bash") {
  const command = String(args.command ?? "");
  // Loading the file into a process is fine; printing or editing it is not.
  const withoutLoading = command.replace(/--env-file(-if-exists)?[= ]\S*\.env\b/g, "");
  if (ENV_FILE.test(withoutLoading)) deny(".env holds secrets. Use .env.example, or --env-file.");
  if (/\bgit\b[^;&|]*\bcommit\b/.test(command)) {
    let diff = "";
    try {
      diff = execFileSync("git", ["diff", "HEAD"], { cwd, encoding: "utf8", maxBuffer: 1 << 28 });
    } catch {
      // No HEAD yet: only the index can be inspected.
    }
    try {
      diff += execFileSync("git", ["diff", "--cached"], {
        cwd,
        encoding: "utf8",
        maxBuffer: 1 << 28,
      });
    } catch {
      deny("Secret guard could not inspect the staged changes.");
    }
    if (SECRET.test(diff)) deny("The changes contain something that looks like a secret.");
  }
} else {
  const path = String(args.file_path ?? args.path ?? "");
  if (ENV_FILE.test(` ${path}`)) deny(".env holds secrets. Use .env.example instead.");
  if (SECRET.test(`${args.content ?? ""}${args.new_string ?? ""}`)) {
    deny("This text contains something that looks like a secret.");
  }
}
