import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { z } from "zod";
import type { OpenSandbox } from "../connector/prepare.ts";
import { PACKAGE_ROOT } from "../connector/settings.ts";
import { createDockerSandbox } from "../core/docker-sandbox.ts";
import { createVercelSandbox, vercelMachines } from "../core/vercel-sandbox.ts";
import { createLiveApp } from "./app.ts";
import { limitMachineTime } from "./machine-time.ts";
import { openLiveDatabase } from "./tables.ts";

const amount = (fallback: number) => z.coerce.number().positive().default(fallback);
const environment = z.object({
  DATABASE_URL: z.string().min(1),
  /** Render sets the second one by itself. */
  PUBLIC_URL: z.url().optional(),
  RENDER_EXTERNAL_URL: z.url().optional(),
  GITHUB_CLIENT_ID: z.string().min(1),
  GITHUB_CLIENT_SECRET: z.string().min(1),
  OPENROUTER_API_KEY: z.string().min(1),
  VERCEL_TOKEN: z.string().optional(),
  VERCEL_TEAM_ID: z.string().optional(),
  VERCEL_PROJECT_ID: z.string().optional(),
  /** "docker" is for trying the live site on a laptop. */
  VIVA_SANDBOX: z.enum(["vercel", "docker"]).default("vercel"),
  VIVA_EXAMS_PER_DAY: amount(3),
  VIVA_DAY_USD: amount(0.5),
  VIVA_TOTAL_USD: amount(5),
  VIVA_EXAM_USD: amount(0.05),
  /** Processor minutes in 30 days. The free plan has 300 for the whole Vercel account. */
  VIVA_MACHINE_MINUTES: amount(200),
  PORT: z.coerce.number().int().default(10_000),
});

function readEnvironment() {
  const read = environment.safeParse(process.env);
  if (read.success) return read.data;
  // Names only: a value could be a key.
  const names = read.error.issues.map((issue) => issue.path.join(".")).join(", ");
  console.error(`Missing or invalid environment variables: ${names}. See .env.example`);
  process.exit(1);
}

const env = readEnvironment();
const publicUrl = (env.PUBLIC_URL ?? env.RENDER_EXTERNAL_URL)?.replace(/\/+$/, "");
if (!publicUrl) {
  console.error("The address of the site is unknown: PUBLIC_URL is needed.");
  process.exit(1);
}
const dist = join(PACKAGE_ROOT, "dist");
if (!existsSync(join(dist, "index.html"))) {
  console.error("The interface is not built: run `npm run build` first.");
  process.exit(1);
}

const { db, close } = await openLiveDatabase(env.DATABASE_URL);

function chooseSandbox(): OpenSandbox {
  if (env.VIVA_SANDBOX === "docker") return createDockerSandbox;
  const { VERCEL_TOKEN: token, VERCEL_TEAM_ID: teamId, VERCEL_PROJECT_ID: projectId } = env;
  if (token && teamId && projectId) {
    const machines = vercelMachines({ token, teamId, projectId });
    const open = limitMachineTime(db, machines, env.VIVA_MACHINE_MINUTES);
    return (root, config) => createVercelSandbox(open, root, config);
  }
  console.warn("No sandbox is configured: questions will come from reading the code only.");
  return () => Promise.reject(new Error("No sandbox is configured."));
}

const app = createLiveApp(db, {
  github: {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    publicUrl,
  },
  limits: {
    perPerson: env.VIVA_EXAMS_PER_DAY,
    dayUsd: env.VIVA_DAY_USD,
    totalUsd: env.VIVA_TOTAL_USD,
    examUsd: env.VIVA_EXAM_USD,
  },
  openSandbox: chooseSandbox(),
});
app.use("*", serveStatic({ root: relative(process.cwd(), dist) || "." }));
app.get("*", async (c) => c.html(await readFile(join(dist, "index.html"), "utf8")));

const server = serve({ fetch: app.fetch, port: env.PORT, hostname: "0.0.0.0" }, () =>
  console.log(`Code Viva: ${publicUrl} (port ${env.PORT})`),
);
process.on("SIGTERM", () => {
  server.close(() => void close().finally(() => process.exit(0)));
});
