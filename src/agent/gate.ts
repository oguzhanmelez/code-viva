import { type Change, isInsideChange } from "../core/change.ts";
import { locateQuote, type Quote, unsupportedNumbers } from "../core/evidence.ts";
import { listProjectFiles, readProjectFile } from "../core/project.ts";

/** Checks every quote against the project. The model proposes; this decides. */
export async function evidenceProblems(
  root: string,
  change: Change,
  evidence: Quote[],
): Promise<string[]> {
  const problems: string[] = [];
  const files = await listProjectFiles(root);
  let touchesChange = false;
  for (const { file, text } of evidence) {
    // The list leaves out secret and ignored files, so an answer cannot show them.
    const source = files.includes(file) ? await readProjectFile(root, file).catch(() => "") : "";
    const place = locateQuote(source, text);
    if (typeof place === "string") problems.push(`the quote from ${file} ${place}.`);
    else if (isInsideChange(change, file, source, text.replace(/^\n+|\s+$/g, ""))) {
      touchesChange = true;
    }
  }
  if (!touchesChange) problems.push("quote at least one line that is part of the change.");
  return problems;
}

const CODE_NAME = /`|#\w|\w\(|\w_\w|(?<!\p{L})\p{Ll}+\p{Lu}/u;
const EITHER_OR = /(?<!\p{L})(?:yoksa|m[ıiuü](?:y\p{L}+)?)(?!\p{L})/giu;

/** "Did we fetch the records page by page, or all at once?" People ask this without code names. */
export function choiceProblems(question: string): string[] {
  const problems = [];
  if (CODE_NAME.test(question)) {
    problems.push("a choice question uses everyday words, without names from the code.");
  }
  if ((question.match(EITHER_OR) ?? []).length < 2) {
    problems.push("a choice question names both ways: '... mı, yoksa ... mı?'");
  }
  return problems;
}

/** Numbers are the inventions people believe most easily. */
export function numberProblems(claims: string[], shown: string[]): string[] {
  const invented = unsupportedNumbers(claims.join("\n"), shown);
  return invented.length === 0
    ? []
    : [
        `the evidence does not show ${invented.join(", ")}; quote the line that does, write numbers as the code does, or drop them.`,
      ];
}
