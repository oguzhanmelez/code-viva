import type { Vector3 } from "three";
import {
  between,
  CHAR,
  CODE_FONT,
  createStage,
  drawn,
  ease,
  flyBetween,
  LINE_HEIGHT,
  PINK,
  type ScrollScene,
  WHITE,
  YELLOW,
} from "./stage.ts";
import { STOPS } from "./stops.ts";
import { penAt, type Stroke, schedule } from "./strokes.ts";

export interface Walk {
  lines: string[];
  /** First and last row each stop is about. */
  rows: [number, number][];
  /** The operator that is struck out at the third stop. */
  changed: { row: number; column: number };
}

/** A ring drawn by hand: it overshoots a little where it closes. */
function ring(x: number, y: number, width: number, height: number): Stroke {
  const at = (h: number, v: number) => `${h * width * 100} ${v * height * 100}`;
  const path = [
    `M${at(-0.5, 0.1)}`,
    `C${at(-0.56, -0.62)} ${at(0.5, -0.72)} ${at(0.53, -0.04)}`,
    `C${at(0.55, 0.66)} ${at(-0.48, 0.68)} ${at(-0.52, -0.02)}`,
    `C${at(-0.53, -0.3)} ${at(-0.4, -0.52)} ${at(-0.2, -0.6)}`,
  ].join(" ");
  return drawn(path, x, y, 0.01);
}

/** The camera walks along one method while the chalk marks what is being asked. */
export async function createWalk(canvas: HTMLCanvasElement, walk: Walk): Promise<ScrollScene> {
  const stage = await createStage(canvas);
  const { camera, look, place, target, chalkLine, distanceFor, half } = stage;
  const code = stage.write(walk.lines, CODE_FONT, "#f2f7f3", 1, LINE_HEIGHT);
  const top = code.height / 2;
  const left = -code.width / 2;
  code.mesh.position.set(0, 0, 0);

  const boxes = walk.rows.map(([first, last]) => {
    const rows = walk.lines.slice(first, last + 1);
    const start = Math.min(...rows.filter(Boolean).map((row) => row.search(/\S/)));
    const end = Math.max(...rows.map((row) => row.length));
    return {
      x: left + ((start + end) / 2) * CHAR,
      y: top - ((first + last + 1) / 2) * LINE_HEIGHT,
      width: (end - start) * CHAR,
      height: (last - first + 1) * LINE_HEIGHT,
    };
  });
  const [tell, run, edit, all] = boxes;
  if (!tell || !run || !edit || !all) throw new Error("The walk has four stops");
  const operator = {
    x: left + (walk.changed.column + 0.5) * CHAR,
    y: top - (walk.changed.row + 0.5) * LINE_HEIGHT,
  };
  const window = (stop: number, from: number, to: number): [number, number] => {
    const begin = STOPS[stop] ?? 0;
    const size = (STOPS[stop + 1] ?? 1) - begin;
    return [begin + size * from, begin + size * to];
  };
  const tick = (x: number, y: number) => drawn("M-50 0 L-12 44 L70 -60", x, y, 0.012);

  const marks = [
    {
      strokes: schedule(
        [ring(tell.x, tell.y, tell.width + 2.4, tell.height + 1)],
        ...window(0, 0.3, 0.62),
      ),
      color: YELLOW,
      half: 0.1,
    },
    {
      strokes: schedule(
        [ring(run.x, run.y, run.width + 2, run.height + 0.9)],
        ...window(1, 0.3, 0.62),
      ),
      color: WHITE,
      half: 0.09,
    },
    {
      strokes: schedule(
        [drawn("M-46 40 L48 -44", operator.x, operator.y, 0.013)],
        ...window(2, 0.24, 0.34),
      ),
      color: PINK,
      half: 0.08,
    },
    {
      strokes: schedule(
        [
          drawn("M4 -40 L-46 -2 L4 34", operator.x - 0.1, operator.y + 1.75, 0.014),
          drawn("M22 -16 L74 -18", operator.x - 0.1, operator.y + 1.75, 0.014),
          drawn("M22 12 L74 10", operator.x - 0.1, operator.y + 1.75, 0.014),
        ],
        ...window(2, 0.4, 0.62),
      ),
      color: YELLOW,
      half: 0.1,
    },
    {
      strokes: schedule(
        [
          tick(left - 1.8, run.y),
          tick(left - 1.8, tell.y),
          tick(left - 1.8, tell.y - 2.6 * LINE_HEIGHT),
        ],
        ...window(3, 0.25, 0.55),
      ),
      color: YELLOW,
      half: 0.12,
    },
  ].map((mark) => ({ ...mark, line: chalkLine(mark.strokes, mark.half, mark.color) }));
  const work = marks.flatMap(({ strokes }) => strokes);
  const ringOf = (index: number) => marks[index]?.line.opacity;

  const fly = (p: number, clock: number) => {
    const narrow = camera.aspect < 1;
    /** Puts a box beside the words: to the right of them, or above them on a phone. */
    const view = (
      box: { x: number; y: number; width: number; height: number },
      tilt: [number, number],
      share: number,
    ) => {
      const far = distanceFor(box.width / (narrow ? 1 : 0.62), box.height, share);
      const aside = narrow ? 0 : far * half * camera.aspect * 0.4;
      const under = narrow ? far * half * 0.42 : 0;
      const at: [number, number, number] = [box.x - aside, box.y - under, 0];
      const from: [number, number, number] = [
        at[0] + tilt[0] * far,
        at[1] + tilt[1] * far,
        far * Math.sqrt(Math.max(0.2, 1 - tilt[0] ** 2 - tilt[1] ** 2)),
      ];
      return { look: at, from };
    };
    const whole = { ...all, x: 0, width: code.width };
    const stays = [
      view(tell, [-0.34, -0.3], 0.78),
      view(run, [0.2, -0.42], 0.84),
      view({ ...operator, width: 15, height: 5 }, [-0.18, -0.16], 0.9),
      view({ ...whole, width: code.width + 4 }, [0.08, 0], 0.86),
    ];
    const first = view({ ...whole, width: code.width * 0.9 }, [-0.5, -0.46], 1.15);
    const stops = [
      { at: 0, ...first },
      ...stays.flatMap((stay, index) => {
        const [arrive] = window(index, 0.28, 1);
        const [leave] = window(index, 0.98, 1);
        return [
          { at: arrive, ...stay },
          { at: leave, ...stay },
        ];
      }),
      { at: 1.01, ...(stays[3] as (typeof stays)[number]) },
    ];
    flyBetween(stops, p, look, place);
    place.x += Math.sin(clock * 0.35) * place.z * 0.015;
    place.y += Math.sin(clock * 0.27 + 1) * place.z * 0.012;
  };

  const focus = code.surface.uniforms.uFocus as { value: Vector3 };
  return stage.start((shown, seconds, clock) => {
    fly(shown, clock);
    for (const { line } of marks) line.now.value = shown;
    // A mark leaves with its question; at the end everything is on the board again.
    const leave = (index: number, stop: number) => {
      const opacity = ringOf(index);
      if (opacity) opacity.value = 1 - between(shown, ...window(stop, 0, 0.2));
    };
    leave(0, 1);
    leave(1, 2);
    leave(2, 3);
    leave(3, 3);

    const stop = STOPS.findLastIndex((at) => shown >= at);
    const box = boxes[stop];
    const dark = stop >= 0 && stop < 3 ? 0.72 : 0;
    const follow = 1 - Math.exp(-seconds * 5);
    if (box) {
      focus.value.x += (box.y - focus.value.x) * follow;
      focus.value.y += (box.height / 2 - focus.value.y) * follow;
    }
    focus.value.z += (dark - focus.value.z) * follow;

    const pen = penAt(work, shown);
    const waiting = work.every(({ from, to }) => shown < from - 0.02 || shown > to + 0.01);
    if (waiting) {
      // Between two marks the stick rests in the air near what it marked.
      const near = place.z * 0.24;
      target.set(pen.x + near * 0.5, pen.y - near * 0.35, near + Math.sin(clock * 1.2) * 0.15);
    } else {
      target.set(pen.x, pen.y, pen.lift * 0.6);
    }
    return {
      firm: waiting ? 4 : 60,
      writing: !waiting && pen.lift === 0,
      size: 0.3 + 0.25 * ease(between(place.z, 14, 45)),
    };
  });
}
