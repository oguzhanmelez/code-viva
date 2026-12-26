import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createLocalApp } from "../../src/connector/server.ts";
import { openSettings, openUrl, pageKey, readSettings } from "../../src/connector/settings.ts";
import { openLocalDatabase } from "../../src/db/local.ts";
import type { Preparation } from "../../src/exam/types.ts";

let folder: string;
let app: Hono;
let store: ReturnType<typeof openSettings>;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "code-viva-local-"));
  vi.stubEnv("VIVA_HOME", join(folder, "home"));
  // Reserved name: nothing could be sent there even by mistake.
  vi.stubEnv("VIVA_MODEL_URL", "https://model.invalid/v1");
  vi.stubEnv("VIVA_MODEL", "some-model");
  execFileSync("git", ["init", "-q"], { cwd: folder });
  await writeFile(join(folder, "package.json"), "{}");
  await writeFile(join(folder, "cart.js"), "export const a = 1;\n");
  store = openSettings();
  app = createLocalApp(await openLocalDatabase(), store).app;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const post = (path: string, body: unknown, token = store.settings.token, host = "localhost:4600") =>
  app.request(`http://${host}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

/** Reads like the developer's own browser. */
const page = (path: string) =>
  app.request(`http://localhost:4600${path}`, {
    headers: { Cookie: `viva_key=${pageKey(store.settings)}` },
  });

test("only the developer's own programs can start an exam on a folder", async () => {
  expect((await post("/api/local/exams", { folder }, "wrong")).status).toBe(401);
  expect((await post("/api/local/stop", {}, "")).status).toBe(401);
  // Being let in as a browser is not enough for what only the command may do.
  const stop = await app.request("http://localhost:4600/api/local/stop", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: `viva_key=${pageKey(store.settings)}` },
    body: "{}",
  });
  expect(stop.status).toBe(403);
});

test("refuses a web page that points its own domain at this computer", async () => {
  const token = store.settings.token;
  expect((await post("/api/local/exams", { folder }, token, "evil.example:4600")).status).toBe(403);
  expect((await app.request("http://evil.example:4600/api/analysis")).status).toBe(403);
});

test("lets in only a browser that was opened from the terminal", async () => {
  const get = (path: string, cookie = "") =>
    app.request(`http://localhost:4600${path}`, { headers: { Cookie: cookie } });
  // Code installed in a container can call itself localhost, but it does not know the key.
  expect((await get("/api/analysis")).status).toBe(401);
  expect((await get("/api/projects", "viva_key=guess")).status).toBe(401);
  const consent = await app.request("http://localhost:4600/api/local/exams/x/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"allowed":true}',
  });
  expect(consent.status).toBe(401);

  const opened = await get(new URL(openUrl("http://localhost:4600//evil.example")).href.slice(21));
  expect(opened.status).toBe(302);
  expect(opened.headers.get("Location")).toBe("/evil.example");
  const cookie = opened.headers.get("Set-Cookie") ?? "";
  expect(cookie).toContain("HttpOnly");
  expect(cookie).not.toContain(store.settings.token);
  expect((await get("/api/analysis", cookie.split(";")[0])).status).toBe(200);
});

test("keeps the token readable only by its owner", async () => {
  const { mode } = await stat(join(folder, "home", "settings.json"));
  expect(mode & 0o777).toBe(0o600);
});

test("sends nothing until the developer allows it, and nothing after a refusal", async () => {
  const response = await post("/api/local/exams", { folder });
  const view = (await response.json()) as Preparation;
  expect(view).toMatchObject({
    stage: "consent",
    files: ["cart.js"],
    destination: "model.invalid (some-model)",
  });
  const read = () => page(`/api/exams/${view.id}`);
  expect((await read()).status).toBe(202);

  await post(`/api/local/exams/${view.id}/consent`, { allowed: false });
  expect(await (await read()).json()).toMatchObject({ stage: "failed" });
  expect(store.settings.allowed).toEqual({});
  // A refusal is final for this exam.
  await post(`/api/local/exams/${view.id}/consent`, { allowed: true });
  expect(await (await read()).json()).toMatchObject({ stage: "failed" });
});

test("takes a folder off the list without touching the folder", async () => {
  const response = await post("/api/projects", { source: folder });
  const { project } = (await response.json()) as { project: { id: string } };
  expect(Object.keys(store.settings.projects)).toEqual([project.id]);
  const removed = await app.request(`http://localhost:4600/api/projects/${project.id}`, {
    method: "DELETE",
    headers: { Cookie: `viva_key=${pageKey(store.settings)}` },
  });
  expect(removed.status).toBe(204);
  expect(await (await page("/api/projects")).json()).toEqual([]);
  expect(readSettings()?.projects).toEqual({});
  expect((await stat(join(folder, "cart.js"))).isFile()).toBe(true);
});

test("shares one workspace between the browser and the command", async () => {
  const response = await post("/api/exams", { example: "quick-lru" });
  expect(response.status).toBe(201);
  expect(response.headers.get("Set-Cookie")).toBeNull();
  const { id } = (await response.json()) as { id: string };
  expect((await page(`/api/exams/${id}`)).status).toBe(200);
});
