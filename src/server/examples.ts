// Imported rather than read from disk, so that bundlers ship them with the server.
import englishGolangLru from "../../content/en/golang-lru.json" with { type: "json" };
import englishPythonSlugify from "../../content/en/python-slugify.json" with { type: "json" };
import englishQuickLru from "../../content/en/quick-lru.json" with { type: "json" };
import golangLru from "../../content/examples/golang-lru.json" with { type: "json" };
import pythonSlugify from "../../content/examples/python-slugify.json" with { type: "json" };
import quickLru from "../../content/examples/quick-lru.json" with { type: "json" };
import { type Language, language } from "../exam/language.ts";
import type { Example, ExampleSummary, ExamQuestion } from "../exam/types.ts";

/** Only words. Results, tests and code stay in the one place where they were measured. */
interface Translation {
  description: string;
  questions: Record<string, Partial<ExamQuestion>>;
}

const inEnglish = (example: Example, { description, questions }: Translation): Example => ({
  ...example,
  description,
  questions: example.questions.map(
    (question) => ({ ...question, ...questions[question.id] }) as ExamQuestion,
  ),
});

const turkish = [quickLru, pythonSlugify, golangLru] as Example[];
const translations = [englishQuickLru, englishPythonSlugify, englishGolangLru] as Translation[];
const examples: Record<Language, Example[]> = {
  tr: turkish,
  en: turkish.map((example, at) => inEnglish(example, translations[at] as Translation)),
};

export const exampleSummaries = (): ExampleSummary[] =>
  examples[language()].map(({ questions, commit: _commit, ...example }) => ({
    ...example,
    questionCount: questions.length,
    topics: [...new Set(questions.map((question) => question.topic))],
  }));

export function exampleQuestions(slug: string): ExamQuestion[] | undefined {
  const example = examples[language()].find((candidate) => candidate.slug === slug);
  return example?.questions.map((question) => ({ ...question, project: example.name }));
}
