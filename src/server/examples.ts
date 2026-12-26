// Imported rather than read from disk, so that bundlers ship them with the server.
import golangLru from "../../content/examples/golang-lru.json" with { type: "json" };
import pythonSlugify from "../../content/examples/python-slugify.json" with { type: "json" };
import quickLru from "../../content/examples/quick-lru.json" with { type: "json" };
import type { Example, ExampleSummary, ExamQuestion } from "../exam/types.ts";

const examples = [quickLru, pythonSlugify, golangLru] as Example[];

export const exampleSummaries: ExampleSummary[] = examples.map(
  ({ questions, commit: _commit, ...example }) => ({
    ...example,
    questionCount: questions.length,
    topics: [...new Set(questions.map((question) => question.topic))],
  }),
);

export function exampleQuestions(slug: string): ExamQuestion[] | undefined {
  const example = examples.find((candidate) => candidate.slug === slug);
  return example?.questions.map((question) => ({ ...question, project: example.name }));
}
