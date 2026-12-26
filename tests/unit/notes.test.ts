import { expect, test } from "vitest";
import { type AnswerRecord, analyse } from "../../src/exam/analysis.ts";
import { sampleRecords } from "../../src/exam/sample.ts";
import { teacherNotes } from "../../web/src/notes.ts";

const [template] = sampleRecords();
const answers = (count: number, fields: Partial<AnswerRecord>) =>
  Array.from({ length: count }, (_, index) => ({
    ...(template as AnswerRecord),
    questionId: `${JSON.stringify(fields)}${index}`,
    ...fields,
  }));
const right = { answer: "caught", outcome: "caught", correct: true, topic: "state" } as const;
const wrong = { ...right, answer: "survived", correct: false } as const;

test("names overconfidence, the usual mistake and the weakest topic", () => {
  const records = [
    ...answers(4, { ...wrong, confidence: 3, topic: "boundary" }),
    ...answers(1, { ...right, confidence: 3, topic: "boundary" }),
  ];
  const notes = teacherNotes(analyse(records));
  expect(notes).toHaveLength(3);
  expect(notes[0]).toContain("5 cevabın 4 tanesi yanlış");
  expect(notes[1]).toContain("4 kez “fark edilmez” dedin");
  expect(notes[2]).toContain("“Sınır koşulları”: 5 soruda 1 doğru");
});

test("names the kind of question that is hard to answer in words", () => {
  const told = { aspect: "limit" } as const;
  const records = [
    ...answers(1, { ...told, selfRating: 3, correct: true }),
    ...answers(3, { ...told, selfRating: 2, correct: false }),
  ];
  const [note] = teacherNotes(analyse(records));
  expect(note).toContain("“Sınırı ne?” diye sorunca zorlanıyorsun: 4 anlatımın 1 tanesi tamdı");
});

test("does not judge on little data and does not invent a weakness", () => {
  expect(teacherNotes(analyse(answers(2, { ...wrong, confidence: 3 })))[0]).toContain("erken");
  expect(teacherNotes(analyse(answers(12, { ...right, confidence: 3 })))).toEqual([
    "Belirgin bir zayıflığın görünmüyor. Böyle devam et.",
  ]);
});
