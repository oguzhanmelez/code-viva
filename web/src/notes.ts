import type { Analysis } from "../../src/exam/analysis.ts";
import { ASPECT_LABELS, percent, TOPIC_LABELS } from "./labels.ts";

/** Below this many answers a percentage says little. */
export const ENOUGH = 5;

/** What someone should get right at each level: chance, in between, nearly always. */
export const EXPECTED = { 1: 33, 2: 65, 3: 95 } as const;

const BIASES: Record<string, (count: number) => string> = {
  "survived/caught": (n) =>
    `Testlerin gücünü küçümsüyorsun: ${n} kez “fark edilmez” dedin, bir test kırıldı. Cevaplamadan önce bu satırı hangi test çalıştırıyor diye sor.`,
  "caught/survived": (n) =>
    `Testlere fazla güveniyorsun: ${n} kez “test kırılır” dedin, hiçbiri fark etmedi. O satırı gerçekten deneyen bir test var mı diye sor.`,
};
const HANGS = (n: number) =>
  `Sonsuz döngüleri ${n} kez karıştırdın. Döngünün bitiş koşulunu bir tur elle izle.`;

/** The examiner's comment: fixed rules over the numbers, no AI. Most useful first. */
export function teacherNotes(data: Analysis): string[] {
  const notes: string[] = [];
  const certain = data.confidence.find((entry) => entry.confidence === 3);
  if (certain && certain.total >= ENOUGH) {
    const right = percent(certain.correct, certain.total);
    if (right < 80) {
      notes.push(
        `“Eminim” dediğin ${certain.total} cevabın ${certain.total - certain.correct} tanesi yanlış. Emin olduğunda bir kez daha bak.`,
      );
    }
  }
  const mistakes = data.matrix
    .filter((cell) => cell.answer !== cell.outcome && cell.count >= 3)
    .sort((a, b) => b.count - a.count)[0];
  if (mistakes) {
    const text = BIASES[`${mistakes.answer}/${mistakes.outcome}`] ?? HANGS;
    notes.push(text(mistakes.count));
  }
  const weakest = data.topics
    .filter((topic) => topic.total >= ENOUGH && percent(topic.correct, topic.total) < 70)
    .sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
  if (weakest) {
    notes.push(
      `En çok çalışman gereken konu “${TOPIC_LABELS[weakest.topic]}”: ${weakest.total} soruda ${weakest.correct} doğru.`,
    );
  }
  const unclear = data.told
    .filter(({ total, full }) => total >= 3 && percent(full, total) < 50)
    .sort((a, b) => a.full / a.total - b.full / b.total)[0];
  if (unclear) {
    notes.push(
      `Biri “${ASPECT_LABELS[unclear.aspect]}” diye sorunca zorlanıyorsun: ${unclear.total} anlatımın ${unclear.full} tanesi tamdı.`,
    );
  }
  if (notes.length > 0) return notes;
  return data.answers < 2 * ENOUGH
    ? ["Yorum yapmak için henüz erken. Bir iki sözlü daha çöz, zayıf yanını burada yazacağım."]
    : ["Belirgin bir zayıflığın görünmüyor. Böyle devam et."];
}
