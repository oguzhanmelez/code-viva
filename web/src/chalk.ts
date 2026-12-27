/** Chalk on a rough board: strokes only catch the high points of a fixed grain. */
import { calm } from "./motion.ts";

export const CHALKS = { white: "#f2f7f3", yellow: "#ffd95a", pink: "#f5a9b4" } as const;
export type Chalk = keyof typeof CHALKS;

const TILE = 256;
const tiles = new Map<string, HTMLCanvasElement>();

/** `cut` is how much of the board the chalk misses, from 0 to 1. */
function grain(chalk: Chalk, cut: number): HTMLCanvasElement {
  const key = `${chalk}${cut}`;
  const known = tiles.get(key);
  if (known) return known;
  const tile = document.createElement("canvas");
  tile.width = TILE;
  tile.height = TILE;
  const context = tile.getContext("2d");
  if (context) {
    const color = Number.parseInt(CHALKS[chalk].slice(1), 16);
    const coarse = Array.from({ length: 64 * 64 }, Math.random);
    const image = context.createImageData(TILE, TILE);
    for (let i = 0; i < TILE * TILE; i++) {
      const patch = coarse[((i / TILE) >> 2) * 64 + ((i % TILE) >> 2)] ?? 0;
      const height = 0.6 * Math.random() + 0.4 * patch;
      image.data[i * 4] = color >> 16;
      image.data[i * 4 + 1] = (color >> 8) & 255;
      image.data[i * 4 + 2] = color & 255;
      image.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (height - cut) * 5));
    }
    context.putImageData(image, 0, 0);
  }
  tiles.set(key, tile);
  return tile;
}

export function chalkStroke(context: CanvasRenderingContext2D, chalk: Chalk, cut: number) {
  context.strokeStyle = context.createPattern(grain(chalk, cut), "repeat") ?? CHALKS[chalk];
  context.lineCap = "round";
  context.lineJoin = "round";
}

export const pixelRatio = () => Math.min(2, window.devicePixelRatio || 1);

/* Dust: one canvas over the window that exists only while something is falling. */

interface Speck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  color: string;
}
const specks: Speck[] = [];
let dustCanvas: HTMLCanvasElement | undefined;

export function dust(x: number, y: number, chalk: Chalk, count = 1) {
  if (calm() || specks.length > 500) return;
  for (let i = 0; i < count; i++) {
    specks.push({
      x: x + (Math.random() - 0.5) * 8,
      y,
      vx: (Math.random() - 0.5) * 40,
      vy: Math.random() * 30,
      size: 0.6 + Math.random() * 1.5,
      life: 0.7 + Math.random() * 0.9,
      color: CHALKS[chalk],
    });
  }
  if (!dustCanvas) startDust();
}

function startDust() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  canvas.className = "dust";
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.append(canvas);
  dustCanvas = canvas;
  let before = performance.now();
  const fall = (now: number) => {
    const seconds = Math.min(0.05, (now - before) / 1000);
    before = now;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = specks.length - 1; i >= 0; i--) {
      const speck = specks[i] as Speck;
      speck.life -= seconds;
      if (speck.life <= 0) {
        specks.splice(i, 1);
        continue;
      }
      speck.vy += 420 * seconds;
      speck.x += speck.vx * seconds;
      speck.y += speck.vy * seconds;
      context.globalAlpha = Math.min(1, speck.life * 1.6);
      context.fillStyle = speck.color;
      context.fillRect(speck.x, speck.y, speck.size, speck.size);
    }
    if (specks.length > 0) {
      requestAnimationFrame(fall);
    } else {
      canvas.remove();
      dustCanvas = undefined;
    }
  };
  requestAnimationFrame(fall);
}

/* Titles: each letter is outlined, then shaded in with the side of the chalk. */

interface Letter {
  char: string;
  x: number;
  baseline: number;
  top: number;
  width: number;
  shading: [number, number][];
}
const OUTLINE = 420;
const SHADE_AFTER = 180;
const SHADE = 480;
const NEXT = 85;

/** Writes the heading's text over itself. The real text stays for readers and search. */
export function writeTitle(
  heading: HTMLElement,
  canvas: HTMLCanvasElement,
  animate: boolean,
): () => void {
  const context = canvas.getContext("2d");
  const scratch = document.createElement("canvas");
  const ink = scratch.getContext("2d");
  if (!context || !ink) {
    heading.classList.add("plain");
    return () => {};
  }
  let letters: Letter[] = [];
  let size = 0;
  let pad = 0;
  let font = "";
  let started = calm() || !animate ? Number.NEGATIVE_INFINITY : 0;
  let frame = 0;
  let stopped = false;

  const measure = () => {
    const style = getComputedStyle(heading);
    size = Number.parseFloat(style.fontSize);
    pad = size * 0.3;
    font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const box = heading.getBoundingClientRect();
    const ratio = pixelRatio();
    canvas.width = Math.ceil((box.width + 2 * pad) * ratio);
    canvas.height = Math.ceil((box.height + 2 * pad) * ratio);
    canvas.style.cssText = `inset:${-pad}px;width:${box.width + 2 * pad}px;height:${box.height + 2 * pad}px`;
    scratch.width = Math.ceil(size * 2 * ratio);
    scratch.height = Math.ceil(size * 1.9 * ratio);
    context.font = font;
    letters = [];
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (let i = 0; i < text.length; i++) {
        const char = text[i] ?? "";
        if (!char.trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getBoundingClientRect();
        const ascent = context.measureText(char).fontBoundingBoxAscent;
        const baseline = rect.top - box.top + pad + ascent;
        letters.push({
          char,
          x: rect.left - box.left + pad,
          baseline,
          top: baseline - size * 0.95,
          width: rect.width,
          shading: shading(rect.width, size),
        });
      }
    }
  };

  const paintLetter = (letter: Letter, age: number) => {
    // A heading that is not laid out yet has no size, and an empty canvas cannot be copied.
    if (scratch.width === 0 || scratch.height === 0) return;
    const ratio = pixelRatio();
    const left = letter.x - size * 0.2;
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.clearRect(0, 0, scratch.width, scratch.height);
    // Drawn in heading coordinates, so the grain stays fixed to the board.
    ink.setTransform(ratio, 0, 0, ratio, -left * ratio, -letter.top * ratio);
    ink.font = font;
    const shaded = Math.min(1, Math.max(0, (age - SHADE_AFTER) / SHADE));
    if (shaded > 0) {
      const points = letter.shading.slice(0, Math.max(2, shaded * letter.shading.length));
      for (const [width, cut] of [
        [0.12, 0.34],
        [0.07, 0.2],
      ] as const) {
        chalkStroke(ink, "white", cut);
        ink.lineWidth = size * width;
        ink.beginPath();
        for (const [x, y] of points) ink.lineTo(letter.x + x, letter.top + y);
        ink.stroke();
      }
      ink.globalCompositeOperation = "destination-in";
      ink.fillText(letter.char, letter.x, letter.baseline);
      ink.globalCompositeOperation = "source-over";
      const [x, y] = points.at(-1) ?? [0, 0];
      if (shaded < 1) {
        const box = canvas.getBoundingClientRect();
        dust(box.left + letter.x + x, box.top + letter.top + y, "white", 1);
      }
    }
    const outlined = Math.min(1, age / OUTLINE);
    chalkStroke(ink, "white", 0.24);
    ink.lineWidth = Math.max(1.5, size * 0.018);
    ink.setLineDash(outlined < 1 ? [size * 4 * outlined, size * 5] : []);
    ink.strokeText(letter.char, letter.x, letter.baseline);
    ink.setLineDash([]);
    context.drawImage(scratch, Math.round(left * ratio), Math.round(letter.top * ratio));
  };

  const paint = (now: number) => {
    frame = 0;
    if (stopped) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    let writing = false;
    letters.forEach((letter, index) => {
      const age = now - started - index * NEXT;
      if (age > 0) paintLetter(letter, age);
      if (age < SHADE_AFTER + SHADE) writing = true;
    });
    if (writing) frame = requestAnimationFrame(paint);
  };

  const resize = new ResizeObserver(() => {
    if (!started) return;
    measure();
    if (!frame) paint(performance.now());
  });
  const visible = new IntersectionObserver(async ([entry]) => {
    if (!entry?.isIntersecting) return;
    visible.disconnect();
    await document.fonts.ready;
    if (stopped) return;
    measure();
    started ||= performance.now();
    paint(performance.now());
    resize.observe(heading);
  });
  visible.observe(heading);
  return () => {
    stopped = true;
    visible.disconnect();
    resize.disconnect();
    cancelAnimationFrame(frame);
  };
}

/** A tight zigzag across the letter's box, slightly uneven like a hand. */
export function shading(width: number, size: number): [number, number][] {
  const height = size * 1.25;
  const slant = height * 0.55;
  const wobble = () => (Math.random() - 0.5) * size * 0.05;
  const points: [number, number][] = [];
  let down = true;
  for (let x = -slant; x < width + size * 0.1; x += size * 0.055) {
    const low: [number, number] = [x + wobble(), height + wobble()];
    const high: [number, number] = [x + slant + wobble(), wobble()];
    points.push(...(down ? [low, high] : [high, low]));
    down = !down;
  }
  return points;
}
