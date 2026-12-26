import type { Analysis } from "../../src/exam/analysis.ts";
import { ASPECT_LABELS, count, percent, TOPIC_LABELS } from "./labels.ts";
import { say } from "./language.ts";

/** Below this many answers a percentage says little. */
export const ENOUGH = 5;

/** What someone should get right at each level: chance, in between, nearly always. */
export const EXPECTED = { 1: 33, 2: 65, 3: 95 } as const;

const times = (n: number) => count(n, "time", "times");
const BIASES: Record<string, (count: number) => string> = {
  "survived/caught": (n) =>
    say(
      `Testlerin gücünü küçümsüyorsun: ${n} kez “fark edilmez” dedin, bir test kırıldı. Cevaplamadan önce bu satırı hangi test çalıştırıyor diye sor.`,
      `You underestimate the tests: ${times(n)} you said “unnoticed” and a test failed. Before you answer, ask which test runs this line.`,
    ),
  "caught/survived": (n) =>
    say(
      `Testlere fazla güveniyorsun: ${n} kez “test kırılır” dedin, hiçbiri fark etmedi. O satırı gerçekten deneyen bir test var mı diye sor.`,
      `You trust the tests too much: ${times(n)} you said “test fails” and none noticed. Ask whether any test really tries that line.`,
    ),
};
const HANGS = (n: number) =>
  say(
    `Sonsuz döngüleri ${n} kez karıştırdın. Döngünün bitiş koşulunu bir tur elle izle.`,
    `You misjudged endless loops ${times(n)}. Follow the loop's end condition by hand for one round.`,
  );

/** The examiner's comment: fixed rules over the numbers, no AI. Most useful first. */
export function teacherNotes(data: Analysis): string[] {
  const notes: string[] = [];
  const certain = data.confidence.find((entry) => entry.confidence === 3);
  if (certain && certain.total >= ENOUGH) {
    const right = percent(certain.correct, certain.total);
    if (right < 80) {
      notes.push(
        say(
          `“Eminim” dediğin ${certain.total} cevabın ${certain.total - certain.correct} tanesi yanlış. Emin olduğunda bir kez daha bak.`,
          `Of your ${certain.total} “Certain” answers, ${certain.total - certain.correct} were wrong. When you feel certain, look once more.`,
        ),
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
      say(
        `En çok çalışman gereken konu “${TOPIC_LABELS[weakest.topic]}”: ${weakest.total} soruda ${weakest.correct} doğru.`,
        `The topic to work on most is “${TOPIC_LABELS[weakest.topic]}”: ${weakest.correct} right out of ${weakest.total}.`,
      ),
    );
  }
  const unclear = data.told
    .filter(({ total, full }) => total >= 3 && percent(full, total) < 50)
    .sort((a, b) => a.full / a.total - b.full / b.total)[0];
  if (unclear) {
    notes.push(
      say(
        `Biri “${ASPECT_LABELS[unclear.aspect]}” diye sorunca zorlanıyorsun: ${unclear.total} anlatımın ${unclear.full} tanesi tamdı.`,
        `You struggle when somebody asks “${ASPECT_LABELS[unclear.aspect]}”: ${unclear.full} of ${unclear.total} explanations were complete.`,
      ),
    );
  }
  if (notes.length > 0) return notes;
  return data.answers < 2 * ENOUGH
    ? [
        say(
          "Yorum yapmak için henüz erken. Bir iki sözlü daha çöz, zayıf yanını burada yazacağım.",
          "It is too early to say much. Take one or two more vivas and I will write your weak spot here.",
        ),
      ]
    : [
        say(
          "Belirgin bir zayıflığın görünmüyor. Böyle devam et.",
          "No clear weakness to see. Keep going like this.",
        ),
      ];
}
