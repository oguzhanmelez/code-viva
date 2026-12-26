import type { Answer, Aspect, Confidence, SelfRating, Topic } from "../../src/exam/types.ts";

export const ANSWER_LABELS: Record<Answer, { choice: string; result: string; short: string }> = {
  caught: { choice: "Bir test kırılır", result: "Testler yakaladı", short: "Test kırılır" },
  survived: {
    choice: "Hiçbir test fark etmez",
    result: "Hiçbir test fark etmedi",
    short: "Fark edilmez",
  },
  hangs: { choice: "Kod sonsuza dek döner", result: "Kod hiç bitmedi", short: "Hiç bitmez" },
};

export const PULL_LABELS = { open: "Açık", merged: "Birleştirildi", closed: "Kapatıldı" };

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  1: "Tahmin",
  2: "Sanırım",
  3: "Eminim",
};

export const TOPIC_LABELS: Record<Topic, string> = {
  boundary: "Sınır koşulları",
  state: "Durum",
  "error-handling": "Hata yönetimi",
  concurrency: "Eşzamanlılık",
  "data-flow": "Veri akışı",
};

export const ASPECT_LABELS: Record<Aspect, string> = {
  choice: "Nasıl yaptık?",
  how: "Nasıl çalışıyor?",
  data: "Veri nereden geliyor?",
  trigger: "Ne zaman çalışıyor?",
  failure: "Ters giderse ne olur?",
  limit: "Sınırı ne?",
  depends: "Neye bağlı?",
  why: "Neden böyle?",
};

/** How well the developer explained something in their own words. */
export const TOLD_LABELS: Record<SelfRating, string> = {
  3: "Tam anlattın",
  2: "Kısmen anlattın",
  1: "Anlatamadın",
};

export const RATING_LABELS: Record<SelfRating, string> = {
  3: "Doğru açıkladım",
  2: "Kısmen",
  1: "Tutmadı",
};

export const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((100 * part) / whole);

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    ...(new Date(iso).getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
