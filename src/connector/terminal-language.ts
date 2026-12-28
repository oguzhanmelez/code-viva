import type { Language } from "../exam/language.ts";

/** English, unless the computer is set to Turkish. VIVA_LANG decides when both are wanted. */
export function terminalLanguage(env: NodeJS.ProcessEnv = process.env): Language {
  const chosen = [env.VIVA_LANG, env.LC_ALL, env.LC_MESSAGES, env.LANG].find(Boolean) ?? "";
  return /^tr\b|^tr_/i.test(chosen) ? "tr" : "en";
}
