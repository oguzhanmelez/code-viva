import { and, eq } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { VivaError } from "../connector/errors.ts";
import { listRepos, parseRepoLink, repoFolder } from "../connector/github.ts";
import { writeMissingTest } from "../connector/missing-test.ts";
import { createPreparations } from "../connector/preparations.ts";
import type { OpenSandbox } from "../connector/prepare.ts";
import { addProjectRoutes, attempt } from "../connector/project-routes.ts";
import { createProjects, type ProjectStore } from "../connector/projects.ts";
import { readerOf } from "../connector/telling-reader.ts";
import { createLimiter } from "../core/limiter.ts";
import type { Database } from "../db/database.ts";
import { say } from "../exam/language.ts";
import type { Session } from "../exam/types.ts";
import { createApp } from "../server/app.ts";
import { createLogin, type GitHubApp, type Person } from "./login.ts";
import { createSpending, type Limits, TEST } from "./spending.ts";
import { projects } from "./tables.ts";

/** The server is small, so repositories are too. */
const MAX_REPO_KB = 60_000;
const MAX_PROJECTS = 20;
const PARALLEL = 2;
/** Waiting longer than this many exams is no fun; better to say so at once. */
const MAX_ACTIVE = 6;
/** Exams about the ready projects need no account, so all visitors share one limit. */
const EXAMPLES_PER_HOUR = 600;

export interface LiveOptions {
  github: GitHubApp;
  limits: Limits;
  openSandbox: OpenSandbox;
}

/** The public site: the shared app, with accounts and spending limits. */
export function createLiveApp(db: Database, { github, limits, openSandbox }: LiveOptions): Hono {
  const login = createLogin(db, github);
  const spending = createSpending(db, limits);
  const people = new WeakMap<Request, Person>();
  const personOf = (c: Context) => people.get(c.req.raw);
  const signedIn = (c: Context): Person => {
    const person = personOf(c);
    if (!person) throw new Error("This route needs somebody who is signed in.");
    return person;
  };
  const preparations = createPreparations(db, {
    // Only public repositories can be connected here, so there is nothing to ask.
    agreed: () => true,
    agree: () => undefined,
    openSandbox,
    parallel: PARALLEL,
    showDetails: false,
    // What it cost and what went wrong, without any code.
    keepTrace: async (id, { steps, rejectedSubmissions, durationMs }) => {
      const costUsd = steps.reduce((sum, step) => sum + step.costUsd, 0);
      const rejected = rejectedSubmissions.length;
      console.log(JSON.stringify({ exam: id, costUsd, steps: steps.length, rejected, durationMs }));
    },
  });

  const oneTestAtATime = createLimiter(1);

  let hour = 0;
  let examples = 0;
  const mayStartExample = () => {
    const now = Math.floor(Date.now() / 3_600_000);
    if (now !== hour) [hour, examples] = [now, 0];
    return ++examples <= EXAMPLES_PER_HOUR;
  };

  const addRoutes = (routes: Hono) => {
    routes.get("/health", (c) => c.text("ok"));
    routes.use("/api/*", async (c, next) => {
      const person = await login.personOf(c);
      if (person) people.set(c.req.raw, person);
      await next();
    });
    login.addRoutes(routes);

    routes.get("/api/session", async (c) => {
      const person = personOf(c);
      const { perPerson: perDay } = limits;
      if (!person) return c.json({ live: true, perDay } satisfies Session);
      const left = await spending.left(login.spenderName(person));
      return c.json({ live: true, perDay, login: person.login, left } satisfies Session);
    });

    routes.post("/api/exams", async (c, next) => {
      if (personOf(c) || mayStartExample()) return next();
      return c.json(
        {
          error: say(
            "Site şu an çok yoğun. Biraz sonra tekrar dene.",
            "The site is very busy right now. Try again a little later.",
          ),
        },
        429,
      );
    });

    const needsLogin = async (c: Context, next: () => Promise<void>) =>
      personOf(c)
        ? next()
        : c.json(
            {
              error: say(
                "Kendi projeni bağlamak için GitHub ile giriş yap.",
                "Sign in with GitHub to connect your own project.",
              ),
            },
            401,
          );
    routes.use("/api/projects", needsLogin);
    routes.use("/api/projects/*", needsLogin);
    routes.use("/api/repos", needsLogin);
    routes.get("/api/repos", (c) =>
      attempt(c, async () => c.json(await listRepos(signedIn(c).login, MAX_REPO_KB))),
    );
    addProjectRoutes(routes, {
      db,
      ownerOf: (c) => {
        const { workspaceId } = signedIn(c);
        return { workspaceId, projects: createProjects(storeFor(db, workspaceId)) };
      },
      start: async (c, request) => {
        const active = preparations.active();
        if (active.includes(request.workspaceId)) {
          throw new VivaError(
            say(
              "Bir sözlün zaten hazırlanıyor. O bitince yenisini başlat.",
              "One of your vivas is already being prepared. Start the next one when it is ready.",
            ),
          );
        }
        if (active.length >= MAX_ACTIVE) {
          throw new VivaError(
            say(
              "Şu an çok kişi sözlü hazırlıyor. Birkaç dakika sonra tekrar dene.",
              "Many people are preparing a viva right now. Try again in a few minutes.",
            ),
          );
        }
        const reservation = await spending.reserve(login.spenderName(signedIn(c)));
        const onEnd = (trace: Parameters<typeof spending.settle>[1]) =>
          spending.settle(reservation, trace);
        try {
          return await preparations.add({ ...request, budgetUsd: limits.examUsd, onEnd });
        } catch (cause) {
          await onEnd(undefined);
          throw cause;
        }
      },
    });

    routes.get("/api/exams/:id", async (c, next) => {
      const person = personOf(c);
      const view = person && preparations.get(c.req.param("id"), person.workspaceId);
      return view ? c.json(view, 202) : next();
    });
  };

  return createApp(db, {
    addRoutes,
    signedInWorkspace: (c) => personOf(c)?.workspaceId,
    secureCookies: github.publicUrl.startsWith("https:"),
    readTelling: async (c, question, words) => {
      const person = personOf(c);
      const read = readerOf(question);
      if (!person || !read) return undefined;
      const reservation = await spending.reserve(login.spenderName(person), "reading");
      // When this throws it may still be billed, so the full amount stays set aside.
      const { marks, costUsd } = await read(words);
      await spending.settle(reservation, { steps: [{ costUsd }] });
      return marks;
    },
    writeTest: async (c, question) => {
      const person = signedIn(c);
      const steps: { costUsd: number }[] = [];
      const reservation = await spending.reserve(login.spenderName(person), "test");
      try {
        return await oneTestAtATime(() =>
          writeMissingTest({
            question,
            projects: createProjects(storeFor(db, person.workspaceId)),
            openSandbox,
            budgetUsd: TEST.usd,
            onCost: (costUsd) => steps.push({ costUsd }),
          }),
        );
      } finally {
        await spending.settle(reservation, { steps });
      }
    },
    onDelete: async (c) => {
      const person = personOf(c);
      if (person) await login.forget(c, person);
    },
  });
}

function storeFor(db: Database, workspaceId: string): ProjectStore {
  const own = eq(projects.workspaceId, workspaceId);
  const all = async () => {
    const rows = await db.select().from(projects).where(own);
    return Object.fromEntries(
      rows.flatMap(({ id, name, source, usedAt }) => {
        const link = parseRepoLink(source);
        return link
          ? [[id, { name, source, folder: repoFolder(link), usedAt: usedAt.toISOString() }]]
          : [];
      }),
    );
  };
  return {
    all,
    async save(id, { name, source, usedAt: used }) {
      const known = await all();
      if (!(id in known) && Object.keys(known).length >= MAX_PROJECTS) {
        throw new VivaError(
          say(
            `En fazla ${MAX_PROJECTS} proje bağlayabilirsin.`,
            `You can connect at most ${MAX_PROJECTS} projects.`,
          ),
        );
      }
      const usedAt = new Date(used);
      await db
        .insert(projects)
        .values({ workspaceId, id, name, source, usedAt })
        .onConflictDoUpdate({ target: [projects.workspaceId, projects.id], set: { usedAt } });
    },
    async remove(id) {
      await db.delete(projects).where(and(own, eq(projects.id, id)));
    },
    allowFolders: false,
    maxRepoKb: MAX_REPO_KB,
  };
}
