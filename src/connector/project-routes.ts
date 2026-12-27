import type { Context, Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { say } from "../exam/language.ts";
import type { Preparation, ScopeChoice } from "../exam/types.ts";
import { readProjectRecord } from "../server/store.ts";
import { VivaError } from "./errors.ts";
import type { ExamRequest } from "./preparations.ts";
import type { createProjects } from "./projects.ts";

const scopeChoice = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("pending") }),
  z.object({ kind: z.literal("commit"), commit: z.string().regex(/^[0-9a-f]{7,40}$/i) }),
  z.object({ kind: z.literal("pull"), number: z.number().int().positive() }),
  z.object({ kind: z.literal("branch"), branch: z.string().min(1).max(200) }),
  z.object({ kind: z.literal("part"), paths: z.array(z.string().min(1).max(500)).min(1).max(25) }),
]);
const projectExam = z.object({
  scope: scopeChoice,
  focus: z.string().trim().max(300).optional(),
});

/** Whoever asks, and what belongs to them. */
export interface Owner {
  workspaceId: string;
  projects: ReturnType<typeof createProjects>;
}

/** Problems the developer can solve go back as a message. */
export async function attempt(c: Context, work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (cause) {
    if (cause instanceof VivaError) return c.json({ error: cause.message }, 422);
    throw cause;
  }
}

export const readBody = (c: Context) => c.req.json().catch(() => undefined);
export const invalid = (c: Context) =>
  c.json({ error: say("Geçersiz istek.", "Invalid request.") }, 400);

/** Connecting a project and starting an exam about it, the same on a laptop and on the site. */
export function addProjectRoutes(
  routes: Hono,
  options: {
    db: Database;
    ownerOf: (c: Context) => Owner;
    start: (c: Context, request: ExamRequest) => Promise<Preparation>;
  },
): void {
  const { db, ownerOf, start } = options;
  // A page from elsewhere cannot send JSON here, and the code only ever runs in the sandbox.
  routes.get("/api/projects", async (c) => c.json(await ownerOf(c).projects.list()));
  routes.post("/api/projects", async (c) => {
    const input = z.object({ source: z.string().min(1).max(500) }).safeParse(await readBody(c));
    if (!input.success) return invalid(c);
    return attempt(c, async () =>
      c.json(await ownerOf(c).projects.connect(input.data.source), 201),
    );
  });
  routes.get("/api/projects/:id", (c) =>
    attempt(c, async () => c.json(await ownerOf(c).projects.view(c.req.param("id")))),
  );
  routes.delete("/api/projects/:id", async (c) => {
    await ownerOf(c).projects.remove(c.req.param("id"));
    return c.body(null, 204);
  });
  routes.get("/api/projects/:id/files", (c) =>
    attempt(c, async () => c.json(await ownerOf(c).projects.files(c.req.param("id")))),
  );
  routes.get("/api/projects/:id/pulls/:number{[0-9]{1,9}}/files", (c) =>
    attempt(c, async () => {
      const { id, number } = c.req.param();
      return c.json(await ownerOf(c).projects.pullFiles(id, Number(number)));
    }),
  );
  routes.get("/api/projects/:id/record", async (c) =>
    c.json(await readProjectRecord(db, ownerOf(c).workspaceId, c.req.param("id"))),
  );
  routes.post("/api/projects/:id/exams", async (c) => {
    const input = projectExam.safeParse(await readBody(c));
    if (!input.success) return invalid(c);
    const projectId = c.req.param("id");
    const { workspaceId, projects } = ownerOf(c);
    return attempt(c, async () => {
      const chosen = await projects.scope(projectId, input.data.scope as ScopeChoice);
      const { project, scope, label, isPublic } = chosen;
      const view = await start(c, {
        workspaceId,
        folder: project.folder,
        project: project.name,
        projectId,
        choice: input.data.scope as ScopeChoice,
        scope,
        label,
        isPublic,
        focus: input.data.focus,
      });
      return c.json(view, 202);
    });
  });
}
