import { say } from "../language.ts";
import type { MapFile, Ring } from "./layout.ts";
import { layoutMap } from "./layout.ts";
import {
  between,
  type ChalkLine,
  createStage,
  drawn,
  ease,
  HAND_FONT,
  type ScrollScene,
  WHITE,
  YELLOW,
} from "./stage.ts";
import { type Point, penAt, type Stroke, schedule, type TimedStroke } from "./strokes.ts";

/** Shares of the view that other things stand on. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Hovered {
  path: string;
  /** In pixels from the corner of the canvas. */
  x: number;
  y: number;
}
export interface MapScene extends ScrollScene {
  /** Wipes the board and draws the map of a project. */
  show(files: MapFile[]): void;
  /** Goes over these files in yellow. */
  mark(paths: string[]): void;
}

const DRAWING = 2.6;
const MARKING = 1.1;
/** So many files are circled one by one; the rest only change colour. */
const CIRCLED = 14;
const DIM = 0.38;

/** A circle by hand, starting at the top and closing with a little overlap. */
const circle = (x: number, y: number, r: number): Stroke => {
  const k = 55;
  const path = `M-8 -101 C-${k + 8} -99 -101 -${k} -100 2 C-99 ${k} -${k} 101 1 100 C${k} 99 101 ${k} 100 -2 C99 -${k} ${k} -103 -4 -98 C-22 -95 -36 -90 -48 -82`;
  return drawn(path, x, y, r / 100);
};
/** A dot is a stroke that hardly moves: its round ends make it a disc. */
const dotAt = ({ x, y }: Point, moment: number): TimedStroke => ({
  points: [
    { x: x - 0.01, y },
    { x: x + 0.01, y },
  ],
  length: 0.02,
  from: moment,
  to: moment,
});

export async function createMap(
  canvas: HTMLCanvasElement,
  options: {
    insets: () => Insets;
    onHover: (at: Hovered | undefined) => void;
    onPick: (path: string) => void;
  },
): Promise<MapScene> {
  const stage = await createStage(canvas);
  const { camera, look, place, target, distanceFor, half } = stage;
  let rings: Ring[] = [];
  let size = { w: 10, h: 6 };
  let clock = 0;
  let begin = 0;
  let drawing: TimedStroke[] = [];
  let shownAt = new Map<string, number>();
  let marking: TimedStroke[] = [];
  let base: ChalkLine[] = [];
  let marks: ChalkLine[] = [];
  let labels: (ReturnType<typeof stage.write> & { from: string })[] = [];
  let leaving: { line: ChalkLine; since: number }[] = [];
  let around: { x: number; y: number; w: number; h: number } | undefined;
  let wanted: string[] = [];

  const wipe = (lines: ChalkLine[]) => {
    leaving.push(...lines.map((line) => ({ line, since: clock })));
  };
  /** Dots of about the same size share a line, because a line has one width. */
  const dots = (some: { x: number; y: number; r: number; at: number }[], color: typeof WHITE) =>
    [...Map.groupBy(some, ({ r }) => Math.ceil(r * 12) / 12)].map(([r, own]) =>
      stage.chalkLine(
        own.map((dot) => dotAt(dot, dot.at)),
        r * 0.92,
        color,
      ),
    );

  const mark = (paths: string[]) => {
    wanted = paths;
    wipe(marks);
    marks = [];
    marking = [];
    around = undefined;
    const names = new Set(paths);
    const found = rings.flatMap((ring) => ring.dots).filter((dot) => names.has(dot.path));
    if (found.length === 0) return;
    const start = Math.max(clock, begin + DRAWING) + 0.15;
    const ordered = [...found].sort((a, b) => a.x - b.x);
    marking = schedule(
      ordered.slice(0, CIRCLED).map(({ x, y, r }) => circle(x, y, r + 0.26)),
      start,
      start + MARKING,
      0.8,
    );
    const at = (i: number) => marking[i]?.to ?? start + (MARKING * i) / ordered.length;
    marks = [
      ...dots(
        ordered.map((dot, i) => ({ ...dot, at: at(i) })),
        YELLOW as unknown as typeof WHITE,
      ),
      stage.chalkLine(marking, 0.09, YELLOW),
    ];
    const xs = found.map(({ x }) => x);
    const ys = found.map(({ y }) => y);
    around = {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
      w: Math.max(...xs) - Math.min(...xs) + 6,
      h: Math.max(...ys) - Math.min(...ys) + 6,
    };
  };

  const show = (files: MapFile[]) => {
    wipe([...base, ...marks, ...labels]);
    base = [];
    marks = [];
    labels = [];
    marking = [];
    around = undefined;
    const layout = layoutMap(files, camera.aspect < 1 ? 0.8 : 1.25);
    rings = layout.rings;
    size = { w: layout.w, h: layout.h };
    begin = clock + 0.25;
    const order = [...rings].sort((a, b) => a.x - b.x);
    drawing = schedule(
      order.map(({ x, y, r }) => circle(x, y, r)),
      begin,
      begin + DRAWING,
      0.5,
    );
    shownAt = new Map(order.map(({ path }, i) => [path, drawing[i]?.to ?? begin]));
    const inside = order.flatMap((ring, i) => {
      const from = drawing[i]?.from ?? begin;
      return ring.dots.map((dot, n) => ({
        ...dot,
        at: from + 0.2 + (0.7 * n) / ring.dots.length,
      }));
    });
    base = [stage.chalkLine(drawing, 0.07, WHITE), ...dots(inside, WHITE)];
    const largest = Math.min(0.95, Math.max(0.5, layout.w / 34));
    labels = order.flatMap((ring) => {
      const name = ring.path === "." ? say("ana klasör", "main folder") : ring.path;
      // A name may not be much wider than its ring; the smallest are only named when pointed at.
      const text = Math.min(largest, (ring.r * 2.7) / (name.length * 0.6));
      if (text < largest * 0.55) return [];
      const label = stage.write([name], HAND_FONT, "#ffd95a", text, 1.3);
      label.mesh.position.set(ring.x + text * 0.2, ring.y - ring.r - text * 0.5, 0);
      return Object.assign(label, { from: ring.path });
    });
    if (wanted.length > 0) mark(wanted);
  };

  const pointer: { x: number; y: number; over: boolean } = { x: 0, y: 0, over: false };
  const under = () => {
    const at = stage.onBoard(pointer.x, pointer.y);
    const ring = rings.find(({ x, y, r }) => Math.hypot(at.x - x, at.y - y) < r);
    const dot = ring?.dots.find(({ x, y, r }) => Math.hypot(at.x - x, at.y - y) < r + 0.12);
    return { at, path: dot?.path ?? ring?.path };
  };
  const { signal } = stage;
  canvas.addEventListener(
    "pointermove",
    (event) => {
      const box = canvas.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left, event.clientY - box.top];
      pointer.x = (x / box.width) * 2 - 1;
      pointer.y = 1 - (y / box.height) * 2;
      pointer.over = event.pointerType !== "touch";
      const { path } = under();
      canvas.style.cursor = path ? "pointer" : "";
      options.onHover(path ? { path, x, y } : undefined);
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerleave",
    () => {
      pointer.over = false;
      options.onHover(undefined);
    },
    { signal },
  );
  canvas.addEventListener(
    "click",
    (event) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = ((event.clientX - box.left) / box.width) * 2 - 1;
      pointer.y = 1 - ((event.clientY - box.top) / box.height) * 2;
      const { path } = under();
      if (path) options.onPick(path);
    },
    { signal },
  );

  const goal = { look: look.clone(), place: place.clone() };
  let settled = false;
  const aim = () => {
    const { left, right, top, bottom } = options.insets();
    const [free, tall] = [1 - left - right, 1 - top - bottom];
    const fit = (w: number, h: number, share: number) => distanceFor(w / free, h / tall, share);
    const whole = fit(size.w + 1, size.h + 2.4, 0.94);
    // Goes closer to what is marked, but never so close that the rest is out of sight.
    const far = around
      ? Math.max(whole * 0.62, Math.min(whole, fit(around.w, around.h, 0.8)))
      : whole;
    const near = around ? 1 - between(far / whole, 0.62, 1) : 0;
    const centre = around ? { x: around.x * near, y: around.y * near } : { x: 0, y: 0 };
    const x = centre.x - (left - right) * far * half * camera.aspect;
    const y = centre.y - 0.4 + (top - bottom) * far * half;
    goal.look.set(x, y, 0);
    const lean = pointer.over ? pointer : { x: 0, y: 0 };
    goal.place.set(x + far * (0.06 + lean.x * 0.05), y - far * (0.2 - lean.y * 0.05), far * 0.975);
  };

  const scene = stage.start((_, seconds, now) => {
    clock = now;
    aim();
    if (settled) {
      look.lerp(goal.look, 1 - Math.exp(-seconds * 2.6));
      place.lerp(goal.place, 1 - Math.exp(-seconds * 2.6));
    } else if (rings.length > 0) {
      // Arrives from close to the board, low, as in the opening.
      settled = true;
      look.copy(goal.look);
      place.set(
        goal.place.x - goal.place.z * 0.5,
        goal.place.y - goal.place.z * 0.5,
        goal.place.z * 0.55,
      );
    }
    leaving = leaving.filter(({ line, since }) => {
      line.opacity.value = Math.min(line.opacity.value, 1 - between(clock, since, since + 0.3));
      if (line.opacity.value > 0) return true;
      line.remove();
      return false;
    });
    const quiet = marks.length > 0 ? DIM : 1;
    for (const line of base) {
      line.now.value = clock;
      line.opacity.value += (quiet - line.opacity.value) * (1 - Math.exp(-seconds * 5));
    }
    for (const line of marks) line.now.value = clock;
    for (const label of labels) {
      const from = shownAt.get(label.from) ?? begin;
      label.opacity.value = ease(between(clock, from, from + 0.4)) * (0.35 + 0.65 * quiet);
    }

    const work = marking.length > 0 && clock > (marking[0]?.from ?? 0) - 0.35 ? marking : drawing;
    const busy = work.length > 0 && clock < (work.at(-1)?.to ?? 0);
    const scale = Math.min(1, place.z / 34);
    if (busy) {
      const pen = penAt(work, clock);
      target.set(pen.x, pen.y, pen.lift * 0.6);
      return { firm: 90, writing: pen.lift === 0, size: 0.6 * scale };
    }
    if (pointer.over) {
      const at = stage.onBoard(pointer.x, pointer.y);
      target.set(at.x + 0.3 * scale, at.y - 0.3 * scale, 0.7);
      return { firm: 14, writing: false, size: 0.5 * scale };
    }
    const rest = place.z * 0.2;
    target.set(size.w * 0.42, -size.h * 0.5 - 0.6 + Math.sin(clock * 1.2) * 0.1, rest);
    return { firm: 3, writing: false, size: 0.6 * scale };
  });
  return { ...scene, show, mark };
}
