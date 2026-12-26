/** Letters as the hand draws them: one line per stroke, in writing order. */

export interface Point {
  x: number;
  y: number;
}
export interface Stroke {
  points: Point[];
  length: number;
}
/** A stroke with the moments at which the chalk starts and leaves it. */
export interface TimedStroke extends Stroke {
  from: number;
  to: number;
}

// Baseline at 0, small letters 100 high, y grows downwards as in SVG. Only M, L and C.
const LETTERS: Record<string, { width: number; strokes: string[] }> = {
  T: { width: 141, strokes: ["M0 -158 L122 -164", "M62 -160 L58 0"] },
  a: {
    width: 125,
    strokes: [
      "M78 -72 C68 -106 10 -112 8 -48 C6 8 62 10 80 -48",
      "M82 -100 L82 -24 C82 0 94 4 106 -8",
    ],
  },
  c: { width: 98, strokes: ["M80 -86 C62 -114 10 -106 8 -48 C6 6 56 12 82 -18"] },
  e: { width: 106, strokes: ["M12 -54 L84 -60 C80 -112 14 -112 10 -48 C8 6 58 12 88 -18"] },
  h: { width: 113, strokes: ["M12 -170 L10 0", "M11 -46 C24 -108 80 -116 80 -58 L82 0"] },
  t: { width: 95, strokes: ["M36 -148 L35 -28 C35 2 56 6 74 -10", "M4 -98 L72 -104"] },
  y: { width: 109, strokes: ["M8 -102 L46 -6", "M88 -104 L40 30 C30 60 10 66 -8 54"] },
  k: { width: 105, strokes: ["M12 -170 L10 0", "M76 -104 L14 -42", "M24 -50 L82 0"] },
  l: { width: 63, strokes: ["M12 -170 L11 -24 C11 2 26 6 42 -8"] },
  ".": { width: 60, strokes: ["M26 -8 L32 -5"] },
  " ": { width: 73, strokes: [] },
};
const LINE = 235;
const STEP = 3;

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** Points along a path made of M, L and C with absolute coordinates. */
export function samplePath(path: string): Stroke {
  const points: Point[] = [];
  for (const [, command, numbers = ""] of path.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = numbers.trim().split(/\s+/).map(Number);
    const pair = (at: number): Point => ({ x: n[at] ?? 0, y: n[at + 1] ?? 0 });
    const start = points.at(-1);
    if (command === "M" || !start) {
      points.push(pair(0));
      continue;
    }
    // A line is a curve whose handles lie on it.
    const [a, b, end] = command === "C" ? [pair(0), pair(2), pair(4)] : [start, pair(0), pair(0)];
    const rough = distance(start, a) + distance(a, b) + distance(b, end);
    const steps = Math.max(2, Math.round(rough / STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const mix = (axis: "x" | "y") =>
        command === "C"
          ? u ** 3 * start[axis] +
            3 * u * u * t * a[axis] +
            3 * u * t * t * b[axis] +
            t ** 3 * end[axis]
          : u * start[axis] + t * end[axis];
      points.push({ x: mix("x"), y: mix("y") });
    }
  }
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += distance(points[i - 1] as Point, points[i] as Point);
  }
  return { points, length };
}

/** Lines of text centred on 0,0, scaled to a width of 1, y pointing up. */
export function writeLines(lines: string[]): { strokes: Stroke[]; height: number; scale: number } {
  const widths = lines.map((line) =>
    [...line].reduce((sum, char) => sum + (LETTERS[char]?.width ?? 0), 0),
  );
  const scale = 1 / Math.max(...widths);
  const height = (170 + (lines.length - 1) * LINE + 60) * scale;
  const strokes = lines.flatMap((line, row) => {
    let x = -(widths[row] ?? 0) / 2;
    return [...line].flatMap((char) => {
      const letter = LETTERS[char];
      if (!letter) throw new Error(`No strokes for "${char}"`);
      const left = x;
      x += letter.width;
      return letter.strokes.map((path) => place(samplePath(path), left, row * LINE, scale, height));
    });
  });
  return { strokes, height, scale };
}

const place = (stroke: Stroke, x: number, y: number, scale: number, height: number): Stroke => ({
  length: stroke.length * scale,
  points: stroke.points.map((point) => ({
    x: (point.x + x) * scale,
    y: height / 2 - (point.y + y + 170) * scale,
  })),
});

/** Spreads strokes over a span of time by their length, with a hop between them. */
export function schedule(strokes: Stroke[], from: number, to: number, hop = 0.35): TimedStroke[] {
  const drawn = strokes.reduce((sum, stroke) => sum + stroke.length, 0);
  const mean = drawn / strokes.length;
  const total = drawn + (strokes.length - 1) * mean * hop;
  const unit = (to - from) / total;
  let at = from;
  return strokes.map((stroke) => {
    const start = at;
    at += stroke.length * unit;
    const timed = { ...stroke, from: start, to: at };
    at += mean * hop * unit;
    return timed;
  });
}

/** Where the tip is at a moment: on a stroke, or hopping to the next one. */
export function penAt(strokes: TimedStroke[], now: number): Point & { lift: number } {
  let before: TimedStroke | undefined;
  for (const stroke of strokes) {
    if (now < stroke.from) {
      const start = stroke.points[0] as Point;
      const end = before?.points.at(-1);
      if (!before || !end) return { ...start, lift: 1 };
      const t = (now - before.to) / (stroke.from - before.to);
      return {
        x: end.x + (start.x - end.x) * t,
        y: end.y + (start.y - end.y) * t,
        lift: Math.sin(Math.PI * t),
      };
    }
    if (now <= stroke.to) {
      const at = ((now - stroke.from) / (stroke.to - stroke.from)) * (stroke.points.length - 1);
      const a = stroke.points[Math.floor(at)] as Point;
      const b = stroke.points[Math.ceil(at)] as Point;
      const t = at % 1;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, lift: 0 };
    }
    before = stroke;
  }
  return { ...(before?.points.at(-1) ?? { x: 0, y: 0 }), lift: 1 };
}
