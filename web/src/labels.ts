import type { Answer, Aspect, Confidence, SelfRating, Topic } from "../../src/exam/types.ts";
import { say } from "./language.ts";

export const ANSWER_LABELS: Record<Answer, { choice: string; result: string; short: string }> = {
  caught: {
    choice: say("Bir test kırılır", "A test fails"),
    result: say("Testler yakaladı", "The tests caught it"),
    short: say("Test kırılır", "Test fails"),
  },
  survived: {
    choice: say("Hiçbir test fark etmez", "No test notices"),
    result: say("Hiçbir test fark etmedi", "No test noticed"),
    short: say("Fark edilmez", "Unnoticed"),
  },
  hangs: {
    choice: say("Kod sonsuza dek döner", "The code runs forever"),
    result: say("Kod hiç bitmedi", "The code never finished"),
    short: say("Hiç bitmez", "Never ends"),
  },
};

export const PULL_LABELS = {
  open: say("Açık", "Open"),
  merged: say("Birleştirildi", "Merged"),
  closed: say("Kapatıldı", "Closed"),
};

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  1: say("Tahmin", "Guess"),
  2: say("Sanırım", "I think so"),
  3: say("Eminim", "Certain"),
};

export const TOPIC_LABELS: Record<Topic, string> = {
  boundary: say("Sınır koşulları", "Boundaries"),
  state: say("Durum", "State"),
  "error-handling": say("Hata yönetimi", "Error handling"),
  concurrency: say("Eşzamanlılık", "Concurrency"),
  "data-flow": say("Veri akışı", "Data flow"),
};

export const ASPECT_LABELS: Record<Aspect, string> = {
  choice: say("Nasıl yaptık?", "How did we build it?"),
  how: say("Nasıl çalışıyor?", "How does it work?"),
  data: say("Veri nereden geliyor?", "Where does the data come from?"),
  trigger: say("Ne zaman çalışıyor?", "When does it run?"),
  failure: say("Ters giderse ne olur?", "What if it goes wrong?"),
  limit: say("Sınırı ne?", "What is the limit?"),
  depends: say("Neye bağlı?", "What does it depend on?"),
  why: say("Neden böyle?", "Why this way?"),
};

/** How well the developer explained something in their own words. */
export const TOLD_LABELS: Record<SelfRating, string> = {
  3: say("Tam anlattın", "You explained it fully"),
  2: say("Kısmen anlattın", "You explained part of it"),
  1: say("Anlatamadın", "You could not explain it"),
};

export const RATING_LABELS: Record<SelfRating, string> = {
  3: say("Doğru açıkladım", "I had it right"),
  2: say("Kısmen", "Partly"),
  1: say("Tutmadı", "It did not match"),
};

export const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((100 * part) / whole);

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(say("tr-TR", "en-GB"), {
    day: "numeric",
    month: "long",
    ...(new Date(iso).getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });

/** A percentage the way the language writes it. */
export const share = (value: number) => say(`%${value}`, `${value}%`);
export const count = (number: number, one: string, many: string) =>
  `${number} ${number === 1 ? one : many}`;
