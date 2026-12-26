import { tool } from "ai";
import { z } from "zod";
import { type CheckResult, type Probe, runCheck } from "../core/probe.ts";
import type { Sandbox } from "../core/sandbox.ts";
import { redactSecrets } from "../core/secrets.ts";

export interface Check extends Probe {
  id: string;
  result: CheckResult;
}

const MAX_CHECKS = 10;

/** Lets the model run small programs against the project and refer to them by id. */
export function createCheckTool(root: string, sandbox: Sandbox) {
  const checks: Check[] = [];
  const checkTool = tool({
    description:
      "Run a small program against the unchanged project and see what it really does. Use it for 'run' questions and to back a claim in an explanation.",
    inputSchema: z.object({
      file: z.string().describe("New file, placed where it can import the project"),
      content: z.string().describe("Prints results as lines that start with 'PROBE: '"),
      command: z.string().describe("Runs the file, for example: node check.mjs"),
    }),
    execute: async (probe) => {
      if (checks.length >= MAX_CHECKS) return { error: "No checks left." };
      const check: Check = {
        id: `c${checks.length + 1}`,
        ...probe,
        result: { ok: false, output: "" },
      };
      checks.push(check);
      check.result = await runCheck(root, sandbox, probe);
      const { ok, output } = check.result;
      return { id: check.id, ok, output: redactSecrets(output).slice(-1_500) };
    },
  });
  return { checkTool, checks };
}
