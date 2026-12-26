import { type Change, isTestFile } from "../core/change.ts";
import type { Quote } from "../core/evidence.ts";
import { readProjectFile } from "../core/project.ts";

/** A changed line that decides how a list of records is fetched. */
export interface Listing {
  file: string;
  line: number;
  text: string;
  /** Every line that shows it, such as the offset and the page size. */
  proof: string[];
  /** False when the code sets no page or limit, so everything comes at once. */
  paged: boolean;
}

/** Calls that always return many records, in the common database libraries. */
const FETCHES_LIST =
  /\.(findMany|findAll|findAndCountAll|paginate|fetchall|ToList|ToListAsync)\(|\.objects\.(all|filter)\(|::all\(/;
/** May return one record or many; counts only together with a limit. */
const QUERIES = /\.select\(|\.find\(\s*[{)]|\bSELECT\b/;
const LIMITS = [
  /\b(skip|take|offset|limit|cursor|page|page_?size|per_?page)\b["']?(\s*:|\(|=(?![=\s]))(?!\s*1\b)/i,
  /\b(LIMIT|OFFSET)\s+(?!1\b)[\d$:?%@{]/,
  /\.paginate\(|\bPageRequest\.of\(|\bPageable\b/,
];
const COMMENT = /^\s*(\/\/|\/?\*|#|--)/;
/** A query rarely spans more lines than this. */
const QUERY_LINES = 15;

/** Finds list fetches in the change. When unsure it stays silent: a forced question must fit. */
export async function findListings(root: string, change: Change): Promise<Listing[]> {
  const found: Listing[] = [];
  for (const { path, ranges } of change.files.filter((file) => !isTestFile(file.path))) {
    const lines = (await readProjectFile(root, path).catch(() => "")).split("\n");
    const isQuery = (text: string) => FETCHES_LIST.test(text) || QUERIES.test(text);
    for (const [index, text] of lines.entries()) {
      const line = index + 1;
      const changed = (last: number) =>
        ranges.some(({ start, end }) => line <= end && last >= start);
      if (COMMENT.test(text) || !isQuery(text)) continue;
      const rest = lines.slice(index + 1, index + QUERY_LINES);
      const next = rest.findIndex(isQuery);
      const query = [text, ...(next === -1 ? rest : rest.slice(0, next))];
      const limits = query.flatMap((part, at) =>
        !COMMENT.test(part) && LIMITS.some((limit) => limit.test(part))
          ? [{ line: line + at, text: part.trim() }]
          : [],
      );
      const [first] = limits;
      const last = limits.at(-1)?.line ?? line;
      // Adding a limit to an old query changes how the list is fetched too.
      if (!changed(last) || !(first || FETCHES_LIST.test(text))) continue;
      const shown = first ?? { line, text: text.trim() };
      const proof = first ? limits.map((limit) => limit.text) : [shown.text];
      found.push({ file: path, ...shown, proof, paged: first !== undefined });
    }
  }
  return found;
}

const ASKS_HOW_MANY =
  /sayfa|parça|birden|tek sefer|topluca|hepsi|tamamı|tümü|\b(pages?|batch(es)?|chunks?|at once|in one go|at a time|everything)\b/iu;

/** True for "page by page, or all at once?" when it rests on a line that decides it. */
export const asksAboutListing = (
  listings: Listing[],
  { aspect, question, evidence }: { aspect: string; question: string; evidence: Quote[] },
): boolean =>
  aspect === "choice" &&
  ASKS_HOW_MANY.test(question) &&
  evidence.some((quote) =>
    listings.some(
      ({ file, proof }) => file === quote.file && proof.some((line) => quote.text.includes(line)),
    ),
  );

export const describeListings = (listings: Listing[]): string =>
  listings
    .slice(0, 3)
    .map(({ file, line, text }) => `${file}:${line} \`${text.slice(0, 120)}\``)
    .join(", ");
