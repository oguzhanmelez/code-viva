import {
  LANGUAGE_COOKIE,
  type Language,
  language,
  readLanguageFrom,
} from "../../src/exam/language.ts";

export { language, say } from "../../src/exam/language.ts";

const YEAR = 365 * 86_400;
const remember = (choice: Language) => {
  // biome-ignore lint/suspicious/noDocumentCookie: the server reads the choice with each request
  document.cookie = `${LANGUAGE_COOKIE}=${choice}; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
};

function choose(): Language {
  const saved = document.cookie.match(new RegExp(`(?:^|; )${LANGUAGE_COOKIE}=(tr|en)`))?.[1];
  if (saved) return saved as Language;
  return navigator.languages.some((name) => name.startsWith("tr")) ? "tr" : "en";
}

// Decided once, before any other module of the page builds its texts. Tests have no page.
if (typeof document !== "undefined") {
  const chosen = choose();
  readLanguageFrom(() => chosen);
  remember(chosen);
  document.documentElement.lang = chosen;
}

/** The page loads again: exams are kept on the server, so nothing is lost. */
export function switchLanguage() {
  remember(language() === "tr" ? "en" : "tr");
  location.reload();
}

/** For comparing texts without looking at capital letters. */
export const lower = (text: string) => text.toLocaleLowerCase(language());
