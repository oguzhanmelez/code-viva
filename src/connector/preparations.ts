import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { type ConfiguredModel, configuredModel } from "../agent/model.ts";
import type { Trace } from "../agent/question-agent.ts";
import { createLimiter } from "../core/limiter.ts";
import type { Database } from "../db/database.ts";
import { analyse } from "../exam/analysis.ts";
import { say } from "../exam/language.ts";
import type { ExamQuestion, Preparation, ScopeChoice } from "../exam/types.ts";
import { createExam, listRecords } from "../server/store.ts";
import { VivaError } from "./errors.ts";
import { fileVersions, findProjectRoot } from "./pending-change.ts";
import { type OpenSandbox, prepareQuestions } from "./prepare.ts";
import { resolveScope, type Scope, type Subject } from "./scope.ts";

/** Below this share of correct answers a topic is asked about first. */
const WEAK_BELOW = 0.7;
const MAX_DETAIL = 3_000;
/** A failed exam stays readable this long. */
const KEEP_FAILED_MS = 3_600_000;

/** What differs between the developer's computer and the live site. */
export interface PreparationHost {
  /** Did the developer already allow sending this folder's code there? */
  agreed: (folder: string, destination: string) => boolean;
  agree: (folder: string, destination: string) => void;
  /** File versions that were in an exam. */
  remember?: (versions: string[]) => void;
  keepTrace: (id: string, trace: Trace) => Promise<void>;
  openSandbox?: OpenSandbox;
  /** How many exams are prepared at the same time. */
  parallel: number;
  /** Raw output of tools may name the machine it ran on. */
  showDetails: boolean;
}

export interface ExamRequest {
  /** Whose exam it is; nobody else can see it. */
  workspaceId: string;
  /** Any folder of the repository. */
  folder: string;
  scope: Scope;
  /** What is examined, in words. */
  label?: string;
  projectId?: string;
  /** What was picked in that project, to find the same code again. */
  choice?: ScopeChoice;
  project?: string;
  focus?: string | undefined;
  /** Published code needs no permission to be read. */
  isPublic?: boolean;
  budgetUsd?: number;
  /** Called once at the end, without a trace when the model was never asked. */
  onEnd?: (trace: Trace | undefined) => Promise<void>;
}

interface Entry {
  view: Preparation;
  request: ExamRequest;
  /** The folder the developer's permission is kept for. */
  home: string;
  ai: ConfiguredModel;
}

/** Whoever was allowed to see the code may also read what is said about it, or add a test. */
function withAi(question: ExamQuestion, request: ExamRequest, destination: string): ExamQuestion {
  if (question.type === "tell") return { ...question, reader: destination };
  if (question.type === "run" || !question.edit) return question;
  const { folder, projectId, choice } = request;
  const from = projectId && choice ? { projectId, choice } : { folder };
  return { ...question, origin: { writer: destination, from } };
}

/** Keeps track of exams whose questions are still being written and proven. */
export function createPreparations(db: Database, host: PreparationHost) {
  const all = new Map<string, Entry>();
  const inTurn = createLimiter(host.parallel);

  async function prepare(id: string, { view, request, ai }: Entry): Promise<void> {
    let subject: Subject | undefined;
    let kept: Trace | undefined;
    const { workspaceId } = request;
    try {
      subject = await resolveScope(request.folder, request.scope);
      const { root, change } = subject;
      const versions = await fileVersions(root, change);
      const { topics } = analyse(await listRecords(db, workspaceId));
      const { questions, details } = await prepareQuestions({
        root,
        project: view.project,
        change,
        wholePart: request.scope.kind === "part",
        focus: request.focus,
        model: ai.model,
        openSandbox: host.openSandbox,
        budgetUsd: request.budgetUsd,
        weakTopics: topics
          .filter(({ correct, total }) => total > 0 && correct / total < WEAK_BELOW)
          .map(({ topic }) => topic),
        onStage: (stage) => Object.assign(view, { stage }),
        onTry: (tried) => Object.assign(view, { tried }),
        onTrace: async (trace) => {
          kept = trace;
          await host.keepTrace(id, trace);
        },
      });
      await createExam(db, {
        id,
        workspaceId,
        kind: "own",
        title: view.project,
        questions: questions.map((question) => withAi(question, request, ai.destination)),
        details: {
          ...details,
          ...(request.projectId && { projectId: request.projectId }),
          ...(request.label && { change: request.label }),
        },
      });
      host.remember?.(versions);
      all.delete(id);
    } catch (cause) {
      const known = cause instanceof VivaError;
      if (!known) console.error(cause);
      view.stage = "failed";
      view.error = known
        ? cause.message
        : say("Beklenmeyen bir hata oldu.", "Something unexpected went wrong.");
      const detail = known ? cause.detail : String(cause);
      if (detail && host.showDetails) view.detail = detail.trim().slice(-MAX_DETAIL);
      setTimeout(() => all.delete(id), KEEP_FAILED_MS).unref();
    } finally {
      await subject?.dispose();
      await request.onEnd?.(kept).catch(console.error);
    }
  }

  const begin = (id: string, entry: Entry) => {
    entry.view.stage = "setup";
    void inTurn(() => prepare(id, entry));
  };

  const active = () =>
    [...all.values()].filter(({ view }) => !["consent", "failed"].includes(view.stage));
  const find = (id: string, workspaceId: string) => {
    const entry = all.get(id);
    return entry?.request.workspaceId === workspaceId ? entry : undefined;
  };

  return {
    get: (id: string, workspaceId: string) => find(id, workspaceId)?.view,
    busy: () => active().length > 0,
    active: () => active().map(({ request }) => request.workspaceId),

    /** Checks what can be checked at once, then works in the background. */
    async add(request: ExamRequest): Promise<Preparation> {
      const { root, change, dispose } = await resolveScope(request.folder, request.scope);
      await dispose();
      const { files } = change;
      const home = await findProjectRoot(request.folder);
      let ai: ConfiguredModel;
      try {
        ai = configuredModel();
      } catch (cause) {
        throw new VivaError(
          say(
            "AI modeli ayarlı değil. Kod Sözlüsü klasöründeki .env dosyasını doldur, sonra `viva stop` yazıp yeniden dene.",
            "The AI model is not set up. Fill in the .env file in the Code Viva folder, then type `viva stop` and try again.",
          ),
          cause,
        );
      }
      const id = randomUUID();
      const view: Preparation = {
        id,
        project: request.project ?? basename(root),
        ...(request.label && { change: request.label }),
        ...(request.projectId && { projectId: request.projectId }),
        files: files.map(({ path }) => path),
        destination: ai.destination,
        stage: "consent",
        tried: 0,
      };
      const entry = { view, request, home, ai };
      all.set(id, entry);
      const agreed = request.isPublic || host.agreed(home, ai.destination);
      if (!ai.leavesComputer || agreed) begin(id, entry);
      return view;
    },

    /** The developer's own decision, made once for a project and a destination. */
    decide(id: string, workspaceId: string, allowed: boolean): Preparation | undefined {
      const entry = find(id, workspaceId);
      if (entry?.view.stage !== "consent") return entry?.view;
      if (allowed) {
        host.agree(entry.home, entry.view.destination);
        begin(id, entry);
      } else {
        entry.view.stage = "failed";
        entry.view.error = say(
          "İzin vermedin. Hiçbir kod gönderilmedi.",
          "You did not allow it. No code was sent.",
        );
      }
      return entry.view;
    },
  };
}
