import { type Reading, readAnswer } from "../agent/answer-reader.ts";
import { configuredModel } from "../agent/model.ts";
import { language } from "../exam/language.ts";
import type { Telling } from "../exam/types.ts";

/** Nobody waits longer than this for a suggestion. */
const TIMEOUT_MS = 45_000;

/**
 * Undefined when the model that is set up now is not the one the developer allowed to see this
 * project. The ready projects never named one, so their answers stay here.
 */
export function readerOf(question: Telling): ((words: string) => Promise<Reading>) | undefined {
  if (!question.reader) return undefined;
  const { model, destination } = configuredModel();
  if (destination !== question.reader) return undefined;
  return (words) =>
    readAnswer({
      model,
      question,
      words,
      language: language(),
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    });
}
