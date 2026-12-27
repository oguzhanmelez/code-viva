/** Shapes shared by the server and the web app. */
import type { DiffLine } from "../core/diff-view.ts";
import type { Mutation } from "../core/mutation.ts";

export const ANSWERS = ["caught", "survived", "hangs"] as const;
export type Answer = (typeof ANSWERS)[number];

export const TOPICS = ["boundary", "state", "error-handling", "concurrency", "data-flow"] as const;
export type Topic = (typeof TOPICS)[number];

/** 1: a guess, 2: fairly sure, 3: certain. */
export type Confidence = 1 | 2 | 3;
/** How well the developer's own words matched, judged by the developer. 1: no, 2: partly, 3: yes. */
export type SelfRating = 1 | 2 | 3;

/** What a colleague asks about finished work. "choice" is which way it was built, out of several. */
export const ASPECTS = [
  "choice",
  "how",
  "data",
  "trigger",
  "failure",
  "limit",
  "depends",
  "why",
] as const;
export type Aspect = (typeof ASPECTS)[number];

interface QuestionBase {
  id: string;
  project: string;
  topic: Topic;
  file: string;
  question: string;
}

/** "What happens to the tests if this line changes?" Everything visible before answering. */
export interface PublicPrediction extends QuestionBase {
  /** Absent, because exams saved before the second kind existed do not have it. */
  type?: undefined;
  diff: DiffLine[];
}

/** "How does this work?" Answered in the developer's own words. */
export interface PublicTelling extends QuestionBase {
  type: "tell";
  aspect: Aspect;
  /** The AI that wrote the question and may read the answer. Absent for the ready projects. */
  reader?: string;
}

/**
 * What the AI found of one point in the developer's words. Only a suggestion: the developer
 * decides, and nothing is graded with it.
 */
export interface PointMark {
  said: boolean;
  /** The words that state the point. Code checked that the developer really wrote them. */
  quote?: string;
  /** What is missing or different. */
  reason?: string;
}

/** "What happens if...?" One of the options is what the code really did. */
export interface PublicScenario extends QuestionBase {
  type: "run";
  options: string[];
}

export type PublicQuestion = PublicPrediction | PublicTelling | PublicScenario;

/** The part that stays on the server until the answer is locked. */
export interface Reveal {
  outcome: Answer;
  failingTests: string[];
  explanation: string;
  /** Output of the same small program on both versions, when no test noticed the edit. */
  proof?: { original: string; mutated: string };
  /** The AI that can write the missing test if the developer asks. Absent when none can. */
  testWriter?: string;
}

/** A test the AI wrote for a gap. It passed on the real code and failed on the edited code. */
export interface MissingTest {
  file: string;
  content: string;
  failingTests: string[];
}

/** How far that test is. "none" also after a restart of the server, which forgets the work. */
export type TestWriting =
  | { state: "none" }
  | { state: "writing" }
  | { state: "done"; test: MissingTest }
  | { state: "failed"; error: string };

/** Never sent to the page: how to find the code of a proven gap again. */
interface GapSource {
  edit?: Mutation;
  origin?: {
    /** Who was allowed to see the code. */
    writer: string;
    from: { folder: string } | { projectId: string; choice: ScopeChoice };
  };
}

/** The same for a "tell" question. The quoted lines were found in the project by code. */
export interface TellingReveal {
  explanation: string;
  /** What a complete answer mentions. The developer ticks what they said. */
  points: string[];
  evidence: { file: string; lines: DiffLine[] }[];
  /** A program that was run against the project, and what it printed. */
  check?: { program: string; output: string };
}

/** The same for a "run" question. The output decided which option is right. */
export interface ScenarioReveal {
  correctOption: number;
  program: string;
  output: string;
  explanation: string;
  evidence: { file: string; lines: DiffLine[] }[];
}

export type Prediction = PublicPrediction & Omit<Reveal, "testWriter"> & GapSource;
export type Telling = PublicTelling & TellingReveal;
export type Scenario = PublicScenario & ScenarioReveal;
export type ExamQuestion = Prediction | Telling | Scenario;

/** One thing people ask about the examined work, with the lines that answer it. */
export interface BriefItem {
  aspect: Aspect;
  question: string;
  answer: string;
  evidence: { file: string; lines: DiffLine[] }[];
}

/** What is known about an exam besides its questions. */
export interface ExamDetails {
  /** What the developer can look up when somebody asks. Shown after the exam. */
  brief?: BriefItem[];
  /** Why some kinds of question are missing. */
  note?: string;
  /** The connected project it belongs to. */
  projectId?: string;
  /** The examined change in words: a pull request, a commit or a branch. */
  change?: string;
}

export interface Example {
  slug: string;
  name: string;
  language: string;
  description: string;
  repo: string;
  commit: string;
  license: string;
  questions: (Omit<Prediction, "project"> | Omit<Telling, "project"> | Omit<Scenario, "project">)[];
}

export type ExampleSummary = Omit<Example, "questions" | "commit"> & {
  questionCount: number;
  topics: Topic[];
};

export interface GivenTelling {
  confidence: Confidence;
  /** For a "tell" question: the developer said everything that matters. */
  correct: boolean;
  rationale: string;
  selfRating: SelfRating | null;
  /** How many points of a "tell" answer were mentioned. Absent when nobody counted. */
  pointsSaid?: number;
}

export type GivenAnswer = GivenTelling & { answer: Answer };
export type GivenScenario = GivenTelling & { option: number };

/** "own" exams come from the developer's own change, on their own computer. */
export type ExamKind = "example" | "review" | "own";

export interface ExamView {
  id: string;
  title: string;
  kind: ExamKind;
  questions: (PredictionView | TellingView | ScenarioView)[];
  /** The brief is left out until every question is answered: it holds the answers. */
  details: ExamDetails;
  hasBrief: boolean;
}

export type PredictionView = PublicPrediction & { given?: GivenAnswer; reveal?: Reveal };
export type TellingView = PublicTelling & { given?: GivenTelling; reveal?: TellingReveal };
export type ScenarioView = PublicScenario & { given?: GivenScenario; reveal?: ScenarioReveal };

/** An exam that does not exist yet, because its questions are still being proven. */
export interface Preparation {
  id: string;
  project: string;
  /** What is examined, in words. */
  change?: string;
  projectId?: string;
  /** The files the exam is about. */
  files: string[];
  /** Who receives the code to write questions. */
  destination: string;
  stage: "consent" | "setup" | "baseline" | "questions" | "failed";
  /** Edits run so far. */
  tried: number;
  error?: string;
  detail?: string;
}

/** Who is using the page, and what the live site still allows them today. */
export type Session =
  { live: false } | { live: true; login?: string; left?: number; perDay: number };

/** One of the developer's public repositories, offered so that nobody has to look up a link. */
export interface RepoSummary {
  name: string;
  source: string;
  language?: string;
  pushedAt?: string;
}

/** What the developer picks to be examined about. */
export type ScopeChoice =
  | { kind: "pending" }
  | { kind: "commit"; commit: string }
  | { kind: "pull"; number: number }
  | { kind: "branch"; branch: string }
  | { kind: "part"; paths: string[] };

/** A connected project and everything in it that can be examined. */
export interface ProjectView {
  id: string;
  name: string;
  source: string;
  kind: "github" | "folder";
  /** Changed files that were not pushed yet. */
  pending: string[];
  commits: { id: string; title: string; date: string; files: number; paths: string[] }[];
  pulls: { number: number; title: string; date: string; state: "open" | "merged" | "closed" }[];
  parts: { path: string; files: number; tooBig: boolean }[];
  /** The code files, largest first, for drawing the project. */
  files: ProjectFile[];
}

export interface ProjectFile {
  path: string;
  size: number;
}

/** What the exams about one project have produced so far. */
export interface ProjectRecord {
  exams: {
    id: string;
    change: string;
    date: string;
    questions: number;
    answered: number;
    /** Right answers and complete explanations together. */
    known: number;
  }[];
  /** Reference sheets of finished exams, newest first. */
  sheets: { examId: string; change: string; date: string; entries: BriefItem[] }[];
  /** Asked and not answered well the last time. */
  unclear: { examId: string; question: string; file: string; explanation: string }[];
  gaps: { examId: string; question: string; file: string }[];
}
