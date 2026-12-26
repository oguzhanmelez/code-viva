/** Both languages stand next to each other in the code, so a text cannot miss its translation. */
export const LANGUAGES = ["tr", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The page keeps the choice in this cookie, so the server answers in the same language. */
export const LANGUAGE_COOKIE = "viva_lang";

let source: () => Language = () => "tr";
/** The page has one language; the server has one for each request. */
export const readLanguageFrom = (read: () => Language) => {
  source = read;
};

export const language = (): Language => source();
export const say = (turkish: string, english: string): string =>
  source() === "en" ? english : turkish;
