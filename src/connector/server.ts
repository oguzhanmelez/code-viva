import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Trace } from "../agent/question-agent.ts";
import { createLimiter } from "../core/limiter.ts";
import type { Database } from "../db/database.ts";
import { openLocalDatabase } from "../db/local.ts";
import { say } from "../exam/language.ts";
import type { Session } from "../exam/types.ts";
import { createApp } from "../server/app.ts";
import { inLanguage, requestedLanguage } from "../server/language.ts";
import { VivaError } from "./errors.ts";
import { writeMissingTest } from "./missing-test.ts";
import { findProjectRoot } from "./pending-change.ts";
import { createPreparations } from "./preparations.ts";
import { addProjectRoutes, attempt, invalid, readBody } from "./project-routes.ts";
import { createProjects } from "./projects.ts";
import {
  APP_NAME,
  baseUrl,
  dataFolder,
  KEY_PARAM,
  openSettings,
  openUrl,
  PACKAGE_ROOT,
  pageKey,
  port,
} from "./settings.ts";
import { readerOf } from "./telling-reader.ts";

const KEY_COOKIE = "viva_key";
const IDLE_LIMIT_MS = 2 * 3_600_000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const newPreparation = z.object({
  folder: z.string().min(1),
  base: z.string().max(200).optional(),
  paths: z.array(z.string().max(500)).max(100).optional(),
});
const decision = z.object({ allowed: z.boolean() });

/** The shared app plus everything that only makes sense on the developer's computer. */
export function createLocalApp(
  db: Database,
  store: ReturnType<typeof openSettings>,
  stop: () => void = () => undefined,
) {
  const { settings } = store;
  const { workspaceId } = settings;
  const preparations = createPreparations(db, {
    agreed: (folder, destination) => settings.allowed[folder] === destination,
    agree: store.allow,
    remember: store.addExamined,
    keepTrace: saveTrace,
    // One at a time: a busy computer makes slow tests look like endless loops.
    parallel: 1,
    showDetails: true,
  });
  const projects = createProjects({
    all: async () => settings.projects,
    save: async (id, project) => store.saveProject(id, project),
    remove: async (id) => store.removeProject(id),
    allowFolders: true,
  });
  const oneAtATime = createLimiter(1);
  const digest = (text: string) => createHash("sha256").update(text).digest();
  const same = (given: string, expected: string) =>
    timingSafeEqual(digest(given), digest(expected));
  const hasToken = (c: Context) =>
    same(c.req.header("Authorization") ?? "", `Bearer ${settings.token}`);
  const forbidden = (c: Context) =>
    c.json({ error: say("Bu isteğe izin yok.", "This request is not allowed.") }, 403);

  const app = new Hono();
  app.use((c, next) => inLanguage(requestedLanguage(c), next));
  // A web page can point its own domain at 127.0.0.1; its requests still carry that name.
  app.use(async (c, next) =>
    LOCAL_HOSTS.has(new URL(c.req.url).hostname) ? next() : forbidden(c),
  );
  // Code that is being installed in a container can reach this computer and claim to be
  // "localhost", so a name is not enough: only a browser that was let in may read or decide.
  app.use(async (c, next) => {
    const key = c.req.query(KEY_PARAM);
    if (key !== undefined && c.req.method === "GET" && same(key, pageKey(settings))) {
      setCookie(c, KEY_COOKIE, key, {
        httpOnly: true,
        sameSite: "Strict",
        path: "/",
        maxAge: 365 * 86_400,
      });
      const { pathname } = new URL(c.req.url);
      // Two slashes would lead to another site.
      return c.redirect(`/${pathname.replace(/^\/+/, "")}`);
    }
    const open = !c.req.path.startsWith("/api/") || c.req.path === "/api/local";
    if (open || hasToken(c) || same(getCookie(c, KEY_COOKIE) ?? "", pageKey(settings))) {
      return next();
    }
    return c.json(
      {
        error: say(
          "Bu tarayıcı henüz tanınmıyor. Terminalde `viva open` yazıp açılan sayfayı kullan.",
          "This browser is not known yet. Type `viva open` in a terminal and use the page that opens.",
        ),
      },
      401,
    );
  });
  const addRoutes = (routes: Hono) => {
    routes.get("/api/local", (c) => c.json({ app: APP_NAME }));
    routes.get("/api/session", (c) => c.json({ live: false } satisfies Session));

    routes.post("/api/local/exams", async (c) => {
      if (!hasToken(c)) return forbidden(c);
      const input = newPreparation.safeParse(await readBody(c));
      if (!input.success) return invalid(c);
      const { folder, base, paths } = input.data;
      return attempt(c, async () => {
        const root = await findProjectRoot(folder);
        const from = await realpath(folder);
        const own = paths?.map((path) => relative(root, resolve(from, path)) || ".");
        return c.json(
          await preparations.add({
            workspaceId,
            folder,
            scope: { kind: "pending", base, paths: own },
          }),
          202,
        );
      });
    });

    // The page itself connects projects.
    addProjectRoutes(routes, {
      db,
      ownerOf: () => ({ workspaceId, projects }),
      start: (_c, request) => preparations.add(request),
    });

    // No token: the page itself asks, so that the developer decides and not a program.
    routes.post("/api/local/exams/:id/consent", async (c) => {
      const input = decision.safeParse(await readBody(c));
      if (!input.success) return invalid(c);
      const view = preparations.decide(c.req.param("id"), workspaceId, input.data.allowed);
      return view ? c.json(view) : c.json({ error: say("Bulunamadı.", "Not found.") }, 404);
    });

    routes.post("/api/local/stop", (c) => {
      if (!hasToken(c)) return forbidden(c);
      setTimeout(stop, 100);
      return c.json({ stopped: true });
    });

    routes.get("/api/exams/:id", async (c, next) => {
      const view = preparations.get(c.req.param("id"), workspaceId);
      return view ? c.json(view, 202) : next();
    });
  };
  app.route(
    "/",
    createApp(db, {
      workspaceId,
      addRoutes,
      readTelling: async (_c, question, words) => (await readerOf(question)?.(words))?.marks,
      writeTest: (_c, question) => oneAtATime(() => writeMissingTest({ question, projects })),
    }),
  );
  return { app, busy: preparations.busy };
}

async function saveTrace(id: string, trace: Trace): Promise<void> {
  const traces = join(dataFolder(), "traces");
  await mkdir(traces, { recursive: true });
  await writeFile(join(traces, `${id}.json`), JSON.stringify(trace, null, 2), { mode: 0o600 });
}

/** Runs until stopped, or in the background until nobody has used it for a while. */
export function startServer({ background }: { background: boolean }): void {
  const dist = join(PACKAGE_ROOT, "dist");
  if (!existsSync(join(dist, "index.html"))) {
    throw new VivaError(
      say(
        "Arayüz derlenmemiş. Kod Sözlüsü klasöründe `npm run build` çalıştır.",
        "The interface is not built. Run `npm run build` in the Code Viva folder.",
      ),
    );
  }
  const keys = join(PACKAGE_ROOT, ".env");
  if (existsSync(keys)) process.loadEnvFile(keys);

  const name = say("Kod Sözlüsü", "Code Viva");
  let lastUse = Date.now();
  let ready: Promise<ReturnType<typeof createLocalApp>>;
  const server = serve(
    {
      port: port(),
      // Only this computer: there is no login, so the network must not reach it.
      hostname: "127.0.0.1",
      async fetch(request) {
        lastUse = Date.now();
        return (await ready).app.fetch(request);
      },
    },
    () => {
      // Only once the port is ours: a second process on one database folder would corrupt it.
      ready = open();
      ready.catch((cause) => {
        console.error(cause);
        process.exit(1);
      });
      // The log of a background server is no place for a key.
      if (background) console.log(`${name}: ${baseUrl()}`);
    },
  );
  server.on("error", (cause: Error) => {
    console.error(
      say(
        `${port()} numaralı kapı açılamadı: ${cause.message}`,
        `Port ${port()} could not be opened: ${cause.message}`,
      ),
    );
    process.exit(1);
  });

  async function open() {
    const db = await openLocalDatabase(join(dataFolder(), "db"));
    const store = openSettings();
    if (!background) console.log(`${name}: ${openUrl(baseUrl(), store.settings)}`);
    const local = createLocalApp(db, store, () => process.exit(0));
    local.app.use("*", serveStatic({ root: relative(process.cwd(), dist) }));
    local.app.get("*", async (c) => c.html(await readFile(join(dist, "index.html"), "utf8")));
    if (background) {
      setInterval(() => {
        if (Date.now() - lastUse > IDLE_LIMIT_MS && !local.busy()) process.exit(0);
      }, 60_000);
    }
    return local;
  }
}
