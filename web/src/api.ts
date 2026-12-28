import type { Analysis } from "../../src/exam/analysis.ts";
import type {
  Answer,
  Confidence,
  ExampleSummary,
  ExamView,
  GivenTelling,
  PointMark,
  Preparation,
  ProjectFile,
  ProjectRecord,
  ProjectView,
  RepoSummary,
  ScopeChoice,
  SelfRating,
  Session,
  TellingReveal,
  TestWriting,
} from "../../src/exam/types.ts";
import type { AnswerResult } from "../../src/server/store.ts";
import { say } from "./language.ts";

/** Exams fetched before their page opens, so the page never starts empty. */
export const openedExams = new Map<string, ExamView>();

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body !== undefined && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  }).catch(() => {
    throw new Error(
      say(
        "Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.",
        "The server cannot be reached. Check your connection and try again.",
      ),
    );
  });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: undefined }));
    throw new Error(
      error ?? say("Bir şeyler ters gitti. Tekrar dene.", "Something went wrong. Try again."),
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const api = {
  session: () => request<Session>("GET", "/session"),
  signOut: () => request<void>("POST", "/sign-out", {}),
  examples: () => request<ExampleSummary[]>("GET", "/examples"),
  startExample: (example: string) => request<{ id: string }>("POST", "/exams", { example }),
  startReview: () => request<{ id: string }>("POST", "/exams", { review: true }),
  exam: async (id: string) => {
    const exam = await request<ExamView | Preparation>("GET", `/exams/${id}`);
    if (!("stage" in exam)) openedExams.set(id, exam);
    return exam;
  },
  projects: () => request<{ id: string; name: string; source: string }[]>("GET", "/projects"),
  repos: () => request<RepoSummary[]>("GET", "/repos"),
  connect: (source: string) =>
    request<{ project: ProjectView; suggested?: ScopeChoice }>("POST", "/projects", { source }),
  project: (id: string) => request<ProjectView>("GET", `/projects/${id}`),
  removeProject: (id: string) => request<void>("DELETE", `/projects/${id}`),
  projectFiles: (id: string) => request<ProjectFile[]>("GET", `/projects/${id}/files`),
  pullFiles: (id: string, number: number) =>
    request<string[]>("GET", `/projects/${id}/pulls/${number}/files`),
  projectRecord: (id: string) => request<ProjectRecord>("GET", `/projects/${id}/record`),
  startProject: (id: string, scope: ScopeChoice, focus: string) =>
    request<Preparation>("POST", `/projects/${id}/exams`, {
      scope,
      ...(focus.trim() && { focus: focus.trim() }),
    }),
  consent: (id: string, allowed: boolean) =>
    request<Preparation>("POST", `/local/exams/${id}/consent`, { allowed }),
  answer: (
    exam: string,
    question: string,
    body: { answer?: Answer; option?: number; confidence: Confidence; rationale: string },
  ) => request<AnswerResult>("POST", `/exams/${exam}/answers/${question}`, body),
  tell: (exam: string, question: string, body: { confidence: Confidence; rationale: string }) =>
    request<{ given: GivenTelling; reveal: TellingReveal }>(
      "POST",
      `/exams/${exam}/answers/${question}`,
      body,
    ),
  /** Which points the AI found in the explanation. Empty when it could not read it. */
  marks: (exam: string, question: string) =>
    request<{ marks?: PointMark[] }>("POST", `/exams/${exam}/answers/${question}/marks`, {}),
  /** Asks for the test that would notice a proven gap, and how far it is. */
  writeTest: (exam: string, question: string) =>
    request<TestWriting>("POST", `/exams/${exam}/answers/${question}/test`, {}),
  testOf: (exam: string, question: string) =>
    request<TestWriting>("GET", `/exams/${exam}/answers/${question}/test`),
  rate: (exam: string, question: string, selfRating: SelfRating, pointsSaid?: number) =>
    request<void>("PATCH", `/exams/${exam}/answers/${question}`, { selfRating, pointsSaid }),
  analysis: (sample: boolean) => request<Analysis>("GET", `/analysis${sample ? "/sample" : ""}`),
  deleteData: () => request<void>("DELETE", "/workspace"),
};
