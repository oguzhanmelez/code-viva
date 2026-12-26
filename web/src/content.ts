import english from "../../content/en/home.json" with { type: "json" };
import turkishTeaser from "../../content/teaser.json" with { type: "json" };
import turkishWalk from "../../content/walk.json" with { type: "json" };
import { language } from "./language.ts";

const inEnglish = language() === "en";

/** The first question of the home page. Its result was measured; only the words change. */
export const teaser = inEnglish ? { ...turkishTeaser, ...english.teaser } : turkishTeaser;

export const walk = inEnglish
  ? {
      ...turkishWalk,
      steps: turkishWalk.steps.map((step, at) => ({ ...step, ...english.walk[at] })),
    }
  : turkishWalk;
