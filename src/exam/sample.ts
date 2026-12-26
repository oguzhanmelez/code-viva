import type { AnswerRecord } from "./analysis.ts";
import { say } from "./language.ts";
import {
  ANSWERS,
  type Answer,
  type Aspect,
  type Confidence,
  type SelfRating,
  TOPICS,
  type Topic,
} from "./types.ts";

const told = (): [Aspect, Topic, string, string][] => [
  [
    "choice",
    "data-flow",
    "src/orders.ts",
    say(
      "Kayıtları sayfa sayfa mı getiriyoruz, yoksa hepsini birden mi?",
      "Do we fetch the records page by page, or all at once?",
    ),
  ],
  [
    "choice",
    "data-flow",
    "src/upload.ts",
    say(
      "Excel dosyası sunucuya tek parça mı gidiyor, yoksa bölünerek mi?",
      "Does the Excel file go to the server in one piece, or in parts?",
    ),
  ],
  [
    "limit",
    "boundary",
    "src/download.ts",
    say(
      "İndirirken bir boyut sınırımız var mı, aşınca ne oluyor?",
      "Is there a size limit for downloads, and what happens beyond it?",
    ),
  ],
  [
    "why",
    "concurrency",
    "src/queue.ts",
    say(
      "Kuyrukta neden aynı anda tek iş çalışıyor?",
      "Why does the queue run only one job at a time?",
    ),
  ],
  [
    "how",
    "state",
    "src/session.ts",
    say(
      "Oturumun süresi dolunca kullanıcı ne görüyor?",
      "What does the user see when the session expires?",
    ),
  ],
  [
    "limit",
    "error-handling",
    "src/retry.ts",
    say(
      "Ödeme servisi cevap vermezse kaç kez deniyoruz?",
      "How often do we try when the payment service does not answer?",
    ),
  ],
];

/** Invented history, so the analysis page can be explored before the first exam. */
export function sampleRecords(now = new Date()): AnswerRecord[] {
  // A fixed seed keeps the page identical on every visit.
  let seed = 7;
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const difficulty = { boundary: 0.1, state: 0.22, "error-handling": 0, concurrency: 0.34 };
  const files = ["src/cart.ts", "src/session.ts", "src/queue.ts", "src/retry.ts", "src/price.ts"];
  const pool = Array.from({ length: 26 }, (_, index) => {
    const outcome: Answer = random() < 0.52 ? "caught" : random() < 0.85 ? "survived" : "hangs";
    return {
      questionId: String(index),
      project: say("örnek-proje", "sample-project"),
      question: say(
        "Örnek soru: bu satır değişseydi testler ne yapardı?",
        "Sample question: what would the tests do if this line changed?",
      ),
      topic: TOPICS[Math.floor(random() * TOPICS.length)] ?? "state",
      file: files[Math.floor(random() * files.length)] ?? "src/cart.ts",
      outcome,
      provenGap: outcome === "survived" && random() < 0.5,
    };
  });
  const predictions = Array.from({ length: 60 }, (_, index): AnswerRecord[] => {
    const question = pool[index % pool.length];
    if (!question) return [];
    const exam = Math.floor(index / 5);
    const { topic, outcome } = question;
    const penalty = topic === "data-flow" ? 0.05 : difficulty[topic];
    const correct = random() < 0.5 + exam * 0.035 - penalty;
    const others = ANSWERS.filter((answer) => answer !== outcome);
    const wrong = random() < 0.75 ? others[0] : others[1];
    const roll = random();
    const confidence: Confidence = roll < 0.25 ? 1 : roll < 0.65 ? 2 : 3;
    return [
      {
        ...question,
        examId: `sample-${exam}`,
        answer: correct ? outcome : (wrong ?? "caught"),
        correct,
        confidence,
        selfRating: random() < 0.5 ? Math.ceil(random() * 3) : null,
        answeredAt: new Date(now.getTime() - (12 - exam) * 3 * 86_400_000 + (index % 5) * 60_000),
      },
    ];
  }).flat();
  const DAY = 86_400_000;
  const questions = told();
  const tellings = Array.from({ length: 15 }, (_, index): AnswerRecord[] => {
    const entry = questions[index % questions.length];
    if (!entry) return [];
    const [aspect, topic, file, question] = entry;
    const exam = 2 + Math.floor((index * 10) / 15);
    const skill = random() + index * 0.035 - (aspect === "limit" ? 0.3 : 0);
    const selfRating: SelfRating = skill > 0.7 ? 3 : skill > 0.3 ? 2 : 1;
    return [
      {
        examId: `sample-${exam}`,
        questionId: `told-${index % questions.length}`,
        project: say("örnek-proje", "sample-project"),
        file,
        question,
        topic,
        aspect,
        correct: selfRating === 3,
        confidence: 2,
        selfRating,
        provenGap: false,
        answeredAt: new Date(now.getTime() - (12 - exam) * 3 * DAY + (10 + index) * 60_000),
      },
    ];
  }).flat();
  return [...predictions, ...tellings];
}
