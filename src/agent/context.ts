import { type Change, isTestFile } from "../core/change.ts";
import { listProjectFiles, readProjectFile } from "../core/project.ts";
import { redactSecrets } from "../core/secrets.ts";

const MAX_CONTEXT_CHARS = 60_000;
const MAX_FILE_CHARS = 24_000;
const MAX_LISTED_FILES = 200;
/** A long diff is cut rather than left out, so the changed files still fit next to it. */
const MAX_DIFF_CHARS = 30_000;

/** Reads project text the way a model may see it: numbered, bounded and without secrets. */
export async function readForModel(root: string, path: string, from = 1, to = Infinity) {
  // The list leaves out secret and git-ignored files, so a model cannot ask for them either.
  if (!(await listProjectFiles(root)).includes(path)) {
    throw new Error(`${path} is not part of the project.`);
  }
  const lines = redactSecrets(await readProjectFile(root, path)).split("\n");
  const numbered = lines
    .map((line, index) => `${index + 1}| ${line}`)
    .slice(Math.max(from, 1) - 1, to)
    .join("\n");
  if (numbered.length <= MAX_FILE_CHARS) return numbered;
  return `${numbered.slice(0, MAX_FILE_CHARS)}\n[truncated: ask for a line range]`;
}

/** The changed code first, then the tests that mention it, until the budget is spent. */
export async function buildContext(root: string, change: Change): Promise<string> {
  const files = await listProjectFiles(root);
  const changed = change.files.filter((file) => !isTestFile(file.path));
  const parts: string[] = [];
  const left: string[] = [];
  let budget = MAX_CONTEXT_CHARS;
  const add = (tag: string, attributes: string, body: string) => {
    if (body.length > budget) return false;
    budget -= body.length;
    parts.push(`<${tag}${attributes}>\n${body}\n</${tag}>`);
    return true;
  };

  if (change.diff) {
    const diff = redactSecrets(change.diff);
    const rest = "\n[truncated: read the changed files for the rest]";
    add("diff", "", diff.length > MAX_DIFF_CHARS ? diff.slice(0, MAX_DIFF_CHARS) + rest : diff);
  }
  for (const { path, ranges } of changed) {
    const lines = ranges.map(({ start, end }) => `${start}-${end}`).join(",");
    const attributes = ` path="${path}" changed_lines="${lines}"`;
    const body = await readForModel(root, path).catch(() => "");
    if (!add("changed_file", attributes, body)) left.push(`${path} (lines ${lines})`);
  }
  if (left.length > 0) {
    add("more_changed_files", ' note="too long to show; use read_file"', left.join("\n"));
  }
  const stems = changed.map(({ path }) => path.replace(/^.*\//, "").replace(/\.\w+$/, ""));
  for (const path of files.filter(isTestFile)) {
    const source = await readProjectFile(root, path).catch(() => "");
    const related = stems.some((stem) => path.includes(stem) || source.includes(stem));
    if (related) add("test_file", ` path="${path}"`, await readForModel(root, path));
  }
  add("project_files", "", files.slice(0, MAX_LISTED_FILES).join("\n"));
  return parts.join("\n\n");
}
