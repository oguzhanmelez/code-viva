import { AsyncLocalStorage } from "node:async_hooks";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { LANGUAGE_COOKIE, type Language, readLanguageFrom } from "../exam/language.ts";

const current = new AsyncLocalStorage<Language>();
let usual: Language = "tr";
readLanguageFrom(() => current.getStore() ?? usual);

/** The language of a program that does not answer requests, such as the `viva` command. */
export const speak = (language: Language) => {
  usual = language;
};

/** Everything `work` starts speaks this language, also what goes on after the answer was sent. */
export const inLanguage = <T>(language: Language, work: () => T): T => current.run(language, work);

export const requestedLanguage = (c: Context): Language =>
  getCookie(c, LANGUAGE_COOKIE) === "en" ? "en" : "tr";
