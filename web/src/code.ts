import type { DiffLine } from "../../src/core/diff-view.ts";

export interface Token {
  kind: "plain" | "comment" | "string" | "keyword";
  text: string;
}

const KEYWORDS =
  "async|await|bool|break|case|class|const|continue|def|defer|del|elif|else|except|export|extends|for|from|func|function|go|if|import|in|interface|is|lambda|let|map|new|nil|not|null|or|package|pass|raise|range|return|static|struct|switch|this|throw|try|type|undefined|var|while|with|yield|True|False|None|true|false";
const PARTS = `("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`[^\`]*\`)|\\b(${KEYWORDS})\\b`;
const SLASHES = new RegExp(`(//.*|^\\s*/?\\*.*)|${PARTS}`, "g");
const HASH = new RegExp(`(#.*)|${PARTS}`, "g");

/** Enough colouring to read one line of code; not a parser. */
export function tokenize(line: string, file: string): Token[] {
  const tokens: Token[] = [];
  let end = 0;
  for (const match of line.matchAll(file.endsWith(".py") ? HASH : SLASHES)) {
    if (match.index > end) tokens.push({ kind: "plain", text: line.slice(end, match.index) });
    const kind = match[1] ? "comment" : match[2] ? "string" : "keyword";
    tokens.push({ kind, text: match[0] });
    end = match.index + match[0].length;
  }
  if (end < line.length) tokens.push({ kind: "plain", text: line.slice(end) });
  return tokens;
}

/** Drops the indentation all lines share, so that more of the code fits. */
export function dedent(lines: DiffLine[]): DiffLine[] {
  const indents = lines.filter((l) => l.text.trim()).map((l) => l.text.search(/\S/));
  const shared = Math.min(...indents);
  return lines.map((line) => ({ ...line, text: line.text.slice(shared) }));
}
