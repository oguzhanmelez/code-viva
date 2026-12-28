import { Mesh, Vector2, Vector3 } from "three";
import * as shaders from "./shaders.ts";
import {
  Band,
  between,
  CHAR,
  CODE_FONT,
  createStage,
  drawn,
  ease,
  flyBetween,
  HAND_FONT,
  LINE_HEIGHT,
  material,
  PINK,
  type ScrollScene,
  scaled,
  WHITE,
  YELLOW,
} from "./stage.ts";
import { type Point, penAt, schedule, type TimedStroke, writeLines } from "./strokes.ts";

export interface Opening {
  /** Line of code that changes, with what surrounds it. */
  lines: string[];
  changed: { line: number; column: number; to: "1" };
  title: string[];
  /** Where the words below the title begin, in pixels from the top. */
  floor: () => number;
  question: string;
}

const TITLE_WIDTH = 13;
/** The menu on top of the page. */
const HEADER_PX = 76;
const HALF_WIDTH = 0.31;
const CODE = { x: -13, y: -13 };
const WRITING = { from: 0.45, to: 2.7 };

/** A chalk writes the title; scrolling flies to a line of code and changes one character. */
export async function createScene(
  canvas: HTMLCanvasElement,
  opening: Opening,
): Promise<ScrollScene> {
  const stage = await createStage(canvas);
  const { camera, look, place, tip, target, flat, chalkLine, distanceFor, half: TAN } = stage;

  const written = writeLines(opening.title);
  const title = schedule(
    written.strokes.map((stroke) => scaled(stroke, TITLE_WIDTH, 0, 0)),
    WRITING.from,
    WRITING.to,
  );
  const titleHeight = written.height * TITLE_WIDTH;
  const titleLine = chalkLine(title, HALF_WIDTH, WHITE);

  const code = stage.write(opening.lines, CODE_FONT, "#f2f7f3", 1, LINE_HEIGHT);
  code.mesh.position.set(CODE.x + code.width / 2, CODE.y - code.height / 2, 0);
  const rowAt = (row: number) => CODE.y - (row + 0.5) * LINE_HEIGHT;
  const spot = {
    x: CODE.x + (opening.changed.column + 0.5) * CHAR,
    y: rowAt(opening.changed.line),
  };
  // The old character is crossed out, the new one goes above it.
  const [strike, one] = [
    schedule([drawn("M-52 34 L54 -40", spot.x, spot.y, 0.01)], 0.4, 0.45),
    schedule(
      [drawn("M-22 -34 L4 -60", 0, 0, 0.01), drawn("M6 -62 L2 34", 0, 0, 0.01)].map((stroke) =>
        scaled(stroke, 1.1, spot.x + 0.35, spot.y + 1.15),
      ),
      0.49,
      0.56,
    ),
  ];
  const strikeLine = chalkLine(strike, 0.07, PINK);
  const oneLine = chalkLine(one, 0.11, YELLOW);

  const askedSize = canvas.clientWidth < canvas.clientHeight ? 1.15 : 1.5;
  const asked = stage.write([opening.question], HAND_FONT, "#ffd95a", askedSize, 1.5);
  const askedTop = CODE.y - code.height - 1.4;
  asked.mesh.position.set(CODE.x + asked.width / 2, askedTop, 0);
  // The tip bobs along the words while they appear.
  const sweep: TimedStroke = {
    from: 0.66,
    to: 0.82,
    length: asked.width,
    points: Array.from({ length: 160 }, (_, i) => ({
      x: CODE.x + (asked.width * i) / 159,
      y: askedTop + Math.sin(i * 1.1) * 0.32,
    })),
  };
  const work = [...strike, ...one, sweep];

  /* What the visitor draws with the same chalk. */
  const own = new Band(5_000);
  const ownSurface = material(shaders.strokeShader, {
    uNow: { value: 1 },
    uOpacity: { value: 1 },
    uColor: { value: new Vector3(...WHITE) },
  });
  const ownMesh = new Mesh(own.geometry, ownSurface);
  ownMesh.frustumCulled = false;
  flat(ownMesh, 2);
  let last: (Point & { length: number }) | undefined;

  const pointer = { x: 0, y: 0, over: false, down: false };
  const onBoard = () => stage.onBoard(pointer.x, pointer.y);
  const drawTo = (at: Point) => {
    const half = 0.13;
    if (!last) {
      last = { ...at, length: 0 };
      return;
    }
    const along = { x: at.x - last.x, y: at.y - last.y };
    const step = Math.hypot(along.x, along.y);
    if (step < 0.05) return;
    const begin = last.length === 0;
    if (begin) own.add(last, along, [0, 1, 99], half, false);
    const length = last.length + step;
    own.add(at, along, [0, 1 + length / half, 99], half, true);
    last = { ...at, length };
  };

  const sway = new Vector2();
  const fly = (p: number) => {
    const narrow = camera.aspect < 1;
    // The title stands in the middle of what the menu and the lead leave free.
    const height = canvas.clientHeight || 1;
    const free = Math.max(opening.floor() - HEADER_PX, height * 0.2) / height;
    const far = Math.max(
      distanceFor(TITLE_WIDTH, titleHeight, narrow ? 0.86 : 0.7),
      distanceFor(0, titleHeight + 2 * HALF_WIDTH, free * 0.94),
    );
    const drop = far * TAN * (1 - (2 * HEADER_PX) / height - free);
    const wide = narrow ? 11 : 9;
    const near = distanceFor(wide, 3, 0.9);
    const both = code.height + 4;
    const back = distanceFor(narrow ? 17 : 31, both, 0.92);
    const middle = { x: CODE.x + (narrow ? 7.6 : 14.4), y: CODE.y - both / 2 + 0.8 };
    const stops: Parameters<typeof flyBetween>[0] = [
      { at: 0, look: [0, -drop, 0], from: [0, -drop, far] },
      { at: 0.06, look: [0, -drop, 0], from: [0, -drop, far] },
      {
        at: 0.36,
        look: [spot.x - 1.2, spot.y + 0.3, 0],
        from: [spot.x - near * 0.75, spot.y - near * 0.55, near * 0.62],
      },
      {
        at: 0.58,
        look: [spot.x - 0.6, spot.y + 0.4, 0],
        from: [spot.x + near * 0.12, spot.y - near * 0.42, near * 0.86],
      },
      { at: 0.84, look: [middle.x, middle.y, 0], from: [middle.x, middle.y, back] },
      { at: 1, look: [middle.x, middle.y, 0], from: [middle.x, middle.y, back * 0.97] },
    ];
    flyBetween(stops, p, look, place);
    place.x += sway.x * place.z * 0.06;
    place.y += sway.y * place.z * 0.04;
  };

  const ahead = new Vector3();
  let clock = 0;
  /** Where the tip should be, how firmly it goes there, and whether it leaves chalk. */
  const guide = (p: number): { firm: number; writing: boolean } => {
    if (p > 0.05) {
      const pen = penAt(work, p);
      const gone = ease(between(p, 0.83, 0.95));
      target.set(pen.x + gone * 9, pen.y - gone * 6, pen.lift * 0.7 + gone * 12);
      // On the way down the stick flies ahead of the camera.
      const near = place.z * 0.3;
      ahead.set(look.x + near * 0.4, look.y - near * 0.5, near);
      target.lerp(ahead, 1 - ease(between(p, 0.26, 0.38)));
      return { firm: pen.lift ? 14 : 60, writing: pen.lift === 0 };
    }
    if (clock < WRITING.to) {
      const pen = penAt(title, clock);
      const arrive = 1 - ease(between(clock, 0, WRITING.from));
      target.set(pen.x + arrive * 6, pen.y - arrive * 5, pen.lift * 0.35 + arrive * 11);
      return { firm: 200, writing: pen.lift === 0 };
    }
    if (pointer.over) {
      const { x, y } = onBoard();
      target.set(x, y, pointer.down ? 0 : 0.5);
      return { firm: pointer.down ? 60 : 16, writing: pointer.down };
    }
    // Rests beside the last word, breathing.
    const x = TITLE_WIDTH * 0.33;
    target.set(x, -titleHeight * 0.33 + Math.sin(clock * 1.3) * 0.12, 2);
    return { firm: 3, writing: false };
  };

  const point = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const box = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - box.left) / box.width) * 2 - 1;
    pointer.y = 1 - ((event.clientY - box.top) / box.height) * 2;
    pointer.over = true;
  };
  canvas.addEventListener("pointermove", point, { signal: stage.signal });
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      point(event);
      canvas.setPointerCapture(event.pointerId);
      pointer.down = true;
      last = undefined;
    },
    { signal: stage.signal },
  );
  for (const name of ["pointerup", "pointercancel"] as const) {
    canvas.addEventListener(name, () => (pointer.down = false), { signal: stage.signal });
  }
  canvas.addEventListener("pointerleave", () => (pointer.over = false), { signal: stage.signal });

  return stage.start((shown, seconds, now) => {
    clock = now;
    const follow = 1 - Math.exp(-seconds * 3);
    sway.x += ((pointer.over ? pointer.x : 0) - sway.x) * follow;
    sway.y += ((pointer.over ? pointer.y : 0) - sway.y) * follow;
    fly(shown);
    if (pointer.down && shown < 0.05 && clock > WRITING.to && tip.z < 0.12) drawTo(tip);
    titleLine.now.value = clock;
    strikeLine.now.value = shown;
    oneLine.now.value = shown;
    // A tall window sees both places at once, so only one of them is there at a time.
    titleLine.opacity.value = 1 - between(shown, 0.5, 0.66);
    (code.surface.uniforms.uOpacity as { value: number }).value = between(shown, 0.05, 0.2);
    (asked.surface.uniforms.uShown as { value: number }).value = between(shown, 0.66, 0.82);
    return { ...guide(shown), size: 1 - 0.58 * between(shown, 0.1, 0.38) };
  });
}
