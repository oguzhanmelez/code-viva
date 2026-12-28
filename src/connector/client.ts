import { spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Analysis } from "../exam/analysis.ts";
import { LANGUAGE_COOKIE, language, say } from "../exam/language.ts";
import type { Answer, Confidence, ExamView, Preparation, SelfRating } from "../exam/types.ts";
import type { AnswerResult } from "../server/store.ts";
import { VivaError } from "./errors.ts";
import { APP_NAME, baseUrl, dataFolder, PACKAGE_ROOT, port, readSettings } from "./settings.ts";

const START_TIMEOUT_MS = 20_000;
export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function isRunning(): Promise<boolean> {
  const response = await fetch(`${baseUrl()}/api/local`).catch(() => undefined);
  if (!response) return false;
  const body = (await response.json().catch(() => undefined)) as { app?: string } | undefined;
  if (body?.app === APP_NAME) return true;
  throw new VivaError(
    say(
      `${port()} numaralı kapıyı başka bir program kullanıyor. VIVA_PORT ile başka bir kapı seç.`,
      `Another program is using port ${port()}. Choose another one with VIVA_PORT.`,
    ),
  );
}

/** One background server owns the database; the command and MCP clients share it. */
export async function ensureServer(): Promise<void> {
  if (await isRunning()) return;
  mkdirSync(dataFolder(), { recursive: true, mode: 0o700 });
  const logFile = join(dataFolder(), "server.log");
  const log = openSync(logFile, "a", 0o600);
  const main = fileURLToPath(new URL("./main.ts", import.meta.url));
  spawn(process.execPath, [main, "serve", "--background"], {
    cwd: PACKAGE_ROOT,
    detached: true,
    stdio: ["ignore", log, log],
  }).unref();
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await pause(200);
    if (await isRunning()) return;
  }
  throw new VivaError(
    say(
      `Yerel sunucu açılamadı. Ayrıntı: ${logFile}`,
      `The local server could not start. Details: ${logFile}`,
    ),
  );
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  await ensureServer();
  const response = await fetch(`${baseUrl()}/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${readSettings()?.token ?? ""}`,
      // The viva is prepared in the language the command speaks.
      Cookie: `${LANGUAGE_COOKIE}=${language()}`,
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (response.status === 204) return undefined as T;
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok)
    throw new VivaError(
      result.error ?? say("Yerel sunucu isteği reddetti.", "The local server refused the request."),
    );
  return result;
}

export const isPreparation = (exam: ExamView | Preparation): exam is Preparation => "stage" in exam;
export const examUrl = (id: string) => `${baseUrl()}/viva/${id}`;
const examPath = (id: string) => `/exams/${encodeURIComponent(id)}`;

/** The same calls the browser makes, for the command line and for MCP. */
export const localApi = {
  prepare: (target: { folder: string; base?: string; paths?: string[] }) =>
    request<Preparation>("POST", "/local/exams", target),
  exam: (id: string) => request<ExamView | Preparation>("GET", examPath(id)),
  answer: (
    id: string,
    question: string,
    answer: { answer?: Answer; option?: number; confidence: Confidence; rationale: string },
  ) =>
    request<AnswerResult>(
      "POST",
      `${examPath(id)}/answers/${encodeURIComponent(question)}`,
      answer,
    ),
  rate: (id: string, question: string, selfRating: SelfRating, pointsSaid?: number) =>
    request<void>("PATCH", `${examPath(id)}/answers/${encodeURIComponent(question)}`, {
      selfRating,
      pointsSaid,
    }),
  analysis: () => request<Analysis>("GET", "/analysis"),
};
export type LocalApi = typeof localApi;

/** Returns false when there was nothing to stop. */
export async function stopServer(): Promise<boolean> {
  if (!(await isRunning())) return false;
  await request("POST", "/local/stop", {});
  // Only then can a new server take the port and the database.
  while (await isRunning()) await pause(50);
  return true;
}
