import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { type Database, exams } from "../db/database.ts";
import { anonymousWorkspace, COOKIE } from "../server/app.ts";
import { projects, sessions, users } from "./tables.ts";

const SESSION = "viva_session";
const PENDING = "viva_login";
const SESSION_DAYS = 30;
const PENDING_SECONDS = 600;
const TIMEOUT_MS = 15_000;
/**
 * GitHub sends people back to the address registered in the OAuth app, so none is sent along.
 * The second one is the address from before; it works until the registration is changed.
 */
const CALLBACKS = ["/sign-in/github/callback", "/giris/github/donus"];

export interface GitHubApp {
  clientId: string;
  clientSecret: string;
  /** The address of this site, without a slash at the end. */
  publicUrl: string;
}
export interface Person {
  githubId: number;
  login: string;
  workspaceId: string;
}

const secret = () => randomBytes(32).toString("base64url");
const hash = (text: string) => createHash("sha256").update(text).digest("base64url");
const tokenAnswer = z.object({ access_token: z.string().min(1) });
const profile = z.object({ id: z.number().int().positive(), login: z.string().min(1) });

/** Signing in with GitHub. It only tells who somebody is; no access to their code is asked. */
export function createLogin(db: Database, app: GitHubApp) {
  const secure = app.publicUrl.startsWith("https:");
  const cookie = { httpOnly: true, sameSite: "Lax", secure, path: "/" } as const;

  async function whoIs(code: string, verifier: string) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const exchange = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: app.clientId,
        client_secret: app.clientSecret,
        code,
        code_verifier: verifier,
      }),
      signal,
    });
    const { access_token } = tokenAnswer.parse(await exchange.json());
    const answer = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${access_token}`,
        "User-Agent": "code-viva",
      },
      signal,
    });
    // The token is not kept: nothing here needs it again.
    return profile.parse(await answer.json());
  }

  /** What somebody did before signing in stays theirs. */
  async function enter(c: Context, { id: githubId, login }: z.infer<typeof profile>) {
    const [user] = await db
      .insert(users)
      .values({ githubId, login, workspaceId: randomUUID() })
      .onConflictDoUpdate({ target: users.githubId, set: { login } })
      .returning();
    if (!user) throw new Error("The user was not stored.");
    const before = anonymousWorkspace(c);
    if (before) {
      const { workspaceId } = user;
      await db.update(exams).set({ workspaceId }).where(eq(exams.workspaceId, before));
      deleteCookie(c, COOKIE, { path: "/" });
    }
    const token = secret();
    const seconds = SESSION_DAYS * 86_400;
    await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
    await db.insert(sessions).values({
      tokenHash: hash(token),
      githubId,
      expiresAt: new Date(Date.now() + seconds * 1_000),
    });
    setCookie(c, SESSION, token, { ...cookie, maxAge: seconds });
  }

  async function leave(c: Context) {
    const token = getCookie(c, SESSION);
    if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
    deleteCookie(c, SESSION, { path: "/" });
  }

  return {
    async personOf(c: Context): Promise<Person | undefined> {
      const token = getCookie(c, SESSION);
      if (!token) return undefined;
      const [row] = await db
        .select({ githubId: users.githubId, login: users.login, workspaceId: users.workspaceId })
        .from(sessions)
        .innerJoin(users, eq(users.githubId, sessions.githubId))
        .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())));
      return row;
    },

    /** The same person gets the same name here, but the database does not say who it is. */
    spenderName: ({ githubId }: Person) =>
      createHmac("sha256", app.clientSecret).update(`person:${githubId}`).digest("base64url"),

    /** Removes the account. The exams are removed with the workspace. */
    async forget(c: Context, { githubId, workspaceId }: Person) {
      await db.delete(projects).where(eq(projects.workspaceId, workspaceId));
      await db.delete(users).where(eq(users.githubId, githubId));
      deleteCookie(c, SESSION, { path: "/" });
    },

    addRoutes(routes: Hono) {
      routes.get("/sign-in/github", (c) => {
        const [state, verifier] = [secret(), secret()];
        setCookie(c, PENDING, `${state}.${verifier}`, { ...cookie, maxAge: PENDING_SECONDS });
        const address = new URL("https://github.com/login/oauth/authorize");
        address.search = new URLSearchParams({
          client_id: app.clientId,
          state,
          code_challenge: hash(verifier),
          code_challenge_method: "S256",
        }).toString();
        return c.redirect(address.href);
      });

      routes.on("GET", CALLBACKS, async (c) => {
        const [state, verifier] = (getCookie(c, PENDING) ?? "").split(".");
        deleteCookie(c, PENDING, { path: "/" });
        const { code, state: given } = c.req.query();
        // Without this, somebody could sign a visitor in to an account that is not theirs.
        if (!state || !verifier || !code || given !== state) {
          return c.redirect("/projects?sign-in=failed");
        }
        try {
          await enter(c, await whoIs(code, verifier));
        } catch (cause) {
          console.error("Sign-in failed:", (cause as Error).name);
          return c.redirect("/projects?sign-in=failed");
        }
        return c.redirect("/projects");
      });

      routes.post("/api/sign-out", async (c) => {
        await leave(c);
        return c.body(null, 204);
      });
    },
  };
}
