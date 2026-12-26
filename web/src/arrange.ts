/** Where every answer stands on the board, for each way of looking at them. */
import type { Answered } from "../../src/exam/analysis.ts";
import { ANSWERS, type Confidence } from "../../src/exam/types.ts";
import { ANSWER_LABELS, CONFIDENCE_LABELS, formatDate, percent, TOPIC_LABELS } from "./labels.ts";
import { EXPECTED } from "./notes.ts";

export const VIEWS = {
  time: "Zaman",
  topic: "Konu",
  confidence: "Eminlik",
  result: "Ne dedin, ne oldu",
  file: "Dosya",
} as const;
export type View = keyof typeof VIEWS;

export interface Label {
  text: string;
  /** Smaller, after the text. */
  note?: string;
  x: number;
  y: number;
  align?: "start" | "middle" | "end";
  strong?: boolean;
}
export interface Line {
  points: { x: number; y: number }[];
  color: "white" | "yellow";
  dashed?: boolean;
}
export interface Arrangement {
  /** One place per answer, in the same order; none for answers this view cannot show. */
  spots: ({ x: number; y: number } | undefined)[];
  labels: Label[];
  lines: Line[];
  /** The room each mark has, in pixels. */
  step: number;
}

const share = (some: Answered[]) =>
  percent(some.filter(({ correct }) => correct).length, some.length);

function groups<K>(answers: Answered[], key: (answer: Answered) => K): Map<K, number[]> {
  const found = new Map<K, number[]>();
  answers.forEach((answer, i) => {
    found.set(key(answer), [...(found.get(key(answer)) ?? []), i]);
  });
  return found;
}

/** Rows of marks with a name in front and a share at the end. */
function rows(
  answers: Answered[],
  named: { name: string; note: string; members: number[] }[],
  w: number,
  h: number,
): Arrangement {
  const narrow = w < 640;
  const left = narrow ? 0 : Math.min(270, w * 0.26);
  const right = w - 84;
  const spots: Arrangement["spots"] = answers.map(() => undefined);
  const labels: Label[] = [];
  const height = h / Math.max(1, named.length);
  const longest = Math.max(1, ...named.map(({ members }) => members.length));
  const step = Math.min(46, height * 0.8, (right - left - 20) / longest);
  named.forEach(({ name, note, members }, row) => {
    const y = height * (row + 0.5);
    const markY = narrow ? y + 14 : y;
    labels.push(
      { text: name, note, x: 0, y: narrow ? y - 14 : y },
      {
        text: `%${share(members.map((i) => answers[i] as Answered))}`,
        x: w,
        y,
        align: "end",
        strong: true,
      },
    );
    members.forEach((i, at) => {
      spots[i] = { x: left + 14 + at * step, y: markY };
    });
  });
  return { spots, labels, lines: [], step };
}

export function arrange(view: View, answers: Answered[], w: number, h: number): Arrangement {
  const pick = (members: number[]) => members.map((i) => answers[i] as Answered);
  if (view === "time") {
    const exams = [...groups(answers, ({ examId }) => examId).values()];
    const left = 52;
    const column = (w - left - 70) / Math.max(1, exams.length);
    const x = (at: number) => left + column * (at + 0.5);
    const most = Math.max(...exams.map(({ length }) => length));
    const step = Math.min(32, (h * 0.42) / most);
    const marksTop = h - 34 - most * step;
    const y = (value: number) => 16 + (marksTop - 60) * (1 - value / 100);
    const spots: Arrangement["spots"] = answers.map(() => undefined);
    exams.forEach((members, at) => {
      members.forEach((i, row) => {
        spots[i] = { x: x(at), y: marksTop + (row + 0.5) * step };
      });
    });
    // Five questions alone swing too much, so three exams are read together.
    const average = exams.map((_, at) =>
      share(pick(exams.slice(Math.max(0, at - 2), at + 1).flat())),
    );
    const last = average.at(-1) ?? 0;
    const day = (at: number) => formatDate(answers[exams[at]?.[0] ?? 0]?.date ?? "");
    const labels: Label[] = [0, 50, 100].map((value) => ({
      text: `%${value}`,
      x: 0,
      y: y(value),
    }));
    labels.push({ text: day(0), x: x(0) - 12, y: h - 12 });
    if (exams.length > 1) {
      labels.push({ text: day(exams.length - 1), x: w - 58, y: h - 12, align: "end" });
    }
    labels.push({ text: `%${last}`, x: w, y: y(last), align: "end", strong: true });
    const grid = [0, 50, 100].map(
      (value): Line => ({
        points: [
          { x: left, y: y(value) },
          { x: w - 70, y: y(value) },
        ],
        color: "white",
        dashed: true,
      }),
    );
    const line = average.map((value, at) => ({ x: x(at), y: y(value) }));
    if (line.length === 1) line.push({ x: x(0) + 24, y: y(last) });
    const lines: Line[] = [...grid, { points: line, color: "yellow" }];
    return { spots, labels, lines, step: Math.min(step, column) };
  }

  if (view === "topic") {
    const named = [...groups(answers, ({ topic }) => topic)]
      .map(([topic, members]) => ({ topic, members }))
      .sort((a, b) => share(pick(a.members)) - share(pick(b.members)))
      .map(({ topic, members }) => ({
        name: TOPIC_LABELS[topic],
        note: `${members.length} soru`,
        members,
      }));
    return rows(answers, named, w, h);
  }

  if (view === "file") {
    const named = [...groups(answers, ({ project, file }) => `${project}\n${file}`)]
      .map(([key, members]) => ({ key, members, wrong: pick(members).filter((a) => !a.correct) }))
      .filter(({ wrong }) => wrong.length > 0)
      .sort((a, b) => b.wrong.length - a.wrong.length)
      .slice(0, 7)
      .map(({ key, members }) => {
        const [project = "", file = ""] = key.split("\n");
        const short = file.length > 26 ? `…${file.slice(-25)}` : file;
        return { name: short, note: project, members };
      });
    return rows(answers, named, w, h);
  }

  const spots: Arrangement["spots"] = answers.map(() => undefined);
  const labels: Label[] = [];
  const lines: Line[] = [];
  if (view === "confidence") {
    const found = groups(answers, ({ confidence }) => confidence);
    const levels: Confidence[] = [1, 2, 3];
    const most = Math.max(...levels.map((level) => found.get(level)?.length ?? 0), 1);
    const across = Math.max(3, Math.ceil(Math.sqrt(most / 2.2)));
    const bottom = h - 74;
    const step = Math.min(64, (bottom - 12) / Math.ceil(most / across), (w / 3 - 30) / across);
    levels.forEach((level, at) => {
      // Right answers at the bottom: the line shows how high they should reach.
      const members = [...(found.get(level) ?? [])].sort(
        (a, b) => Number(answers[b]?.correct) - Number(answers[a]?.correct),
      );
      const x = (w / 3) * (at + 0.5);
      members.forEach((i, n) => {
        spots[i] = {
          x: x + ((n % across) - (across - 1) / 2) * step,
          y: bottom - (Math.floor(n / across) + 0.5) * step,
        };
      });
      const own = pick(members);
      const right = own.filter(({ correct }) => correct).length;
      labels.push(
        { text: CONFIDENCE_LABELS[level], x, y: h - 48, align: "middle", strong: true },
        {
          text: !own.length
            ? "cevap yok"
            : w < 640
              ? `${right}/${own.length} doğru`
              : `${own.length} cevapta ${right} doğru`,
          x,
          y: h - 14,
          align: "middle",
        },
      );
      if (own.length === 0) return;
      const y = bottom - (EXPECTED[level] / 100) * (own.length / across) * step;
      const half = (across * step) / 2 + 14;
      lines.push({
        points: [
          { x: x - half, y },
          { x: x + half, y },
        ],
        color: "yellow",
      });
    });
    return { spots, labels, lines, step };
  }

  // What was said (rows) against what happened (columns); the diagonal is right.
  const narrow = w < 640;
  const side = narrow ? 0 : 190;
  let room = 46;
  const [cw, ch] = [(w - side) / 3, (h - 44) / 3];
  ANSWERS.forEach((answer, row) => {
    labels.push({
      text: `“${ANSWER_LABELS[answer].short}”`,
      note: "dedin",
      x: 0,
      y: narrow ? 66 + ch * row : 44 + ch * (row + 0.5),
    });
    ANSWERS.forEach((outcome, column) => {
      const x = side + cw * (column + 0.5);
      if (row === 0) labels.push({ text: ANSWER_LABELS[outcome].short, x, y: 14, align: "middle" });
      const members = answers.flatMap((a, i) =>
        a.answer === answer && a.outcome === outcome ? [i] : [],
      );
      const across = Math.max(1, Math.ceil(Math.sqrt((members.length * cw) / ch)));
      const down = Math.ceil(members.length / across);
      const step = Math.min(46, (cw - 24) / across, (ch - (narrow ? 60 : 20)) / Math.max(1, down));
      room = Math.min(room, step);
      members.forEach((i, n) => {
        const inRow = Math.min(across, members.length - Math.floor(n / across) * across);
        spots[i] = {
          x: x + ((n % across) - (inRow - 1) / 2) * step,
          y:
            (narrow ? 66 : 44) +
            ch * (row + 0.5) +
            (Math.floor(n / across) - (down - 1) / 2) * step,
        };
      });
    });
  });
  for (const at of [1, 2]) {
    lines.push(
      {
        points: [
          { x: side, y: 44 + ch * at },
          { x: w, y: 44 + ch * at },
        ],
        color: "white",
        dashed: true,
      },
      {
        points: [
          { x: side + cw * at, y: 44 },
          { x: side + cw * at, y: h },
        ],
        color: "white",
        dashed: true,
      },
    );
  }
  return { spots, labels, lines, step: room };
}

/** One sentence that says what this view shows for these answers. */
export function insight(view: View, answers: Answered[]): string {
  const exams = [...groups(answers, ({ examId }) => examId).values()].map((members) =>
    members.map((i) => answers[i] as Answered),
  );
  switch (view) {
    case "time": {
      if (exams.length < 4) return "Gidişatı görmek için birkaç sözlü daha gerek.";
      const from = share(exams.slice(0, 3).flat());
      const to = share(exams.slice(-3).flat());
      if (to - from >= 8) return `İlk sözlülerinde %${from} biliyordun, şimdi %${to}.`;
      if (from - to >= 8) return `Son sözlülerin daha zor geçti: %${from}, şimdi %${to}.`;
      return `Aynı yerdesin: başta %${from}, şimdi %${to}.`;
    }
    case "topic": {
      const [weak] = [...groups(answers, ({ topic }) => topic)]
        .filter(([, members]) => members.length >= 3)
        .map(([topic, members]) => ({
          topic,
          right: share(members.map((i) => answers[i] as Answered)),
        }))
        .sort((a, b) => a.right - b.right);
      if (!weak) return "Konuları karşılaştırmak için henüz az cevap var.";
      return `En çok “${TOPIC_LABELS[weak.topic]}” sorularında takılıyorsun.`;
    }
    case "confidence": {
      const sure = answers.filter(({ confidence }) => confidence === 3);
      if (sure.length === 0) return "Henüz hiçbir cevabından emin olmadın.";
      const wrong = sure.filter(({ correct }) => !correct).length;
      if (wrong === 0) return "Emin olduğun her şeyi bildin.";
      return `“Eminim” dediğin ${sure.length} cevabın ${wrong} tanesi yanlıştı.`;
    }
    case "result": {
      const missed = answers.filter(
        (a) => a.answer === "caught" && a.outcome === "survived",
      ).length;
      const doubted = answers.filter(
        (a) => a.answer === "survived" && a.outcome === "caught",
      ).length;
      if (missed === 0 && doubted === 0) return "Testlerin neyi göreceğini iyi biliyorsun.";
      return missed >= doubted
        ? `Testlere fazla güveniyorsun: ${missed} kez “kırılır” dedin, kırılmadı.`
        : `Testleri küçümsüyorsun: ${doubted} kez “fark edilmez” dedin, yakaladılar.`;
    }
    case "file": {
      const [worst] = [...groups(answers, ({ file }) => file)]
        .map(([file, members]) => ({
          file,
          wrong: members.filter((i) => !answers[i]?.correct).length,
        }))
        .sort((a, b) => b.wrong - a.wrong);
      if (!worst?.wrong) return "Yanlış cevabın olan bir dosya yok.";
      return `En çok ${worst.file.split("/").at(-1)} dosyasında yanıldın.`;
    }
  }
}
