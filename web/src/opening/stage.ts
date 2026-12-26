/** A board, a stick of chalk and a camera. Each scene decides where they go. */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CustomBlending,
  LatheGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import * as shaders from "./shaders.ts";
import { type Point, type Stroke, samplePath, type TimedStroke } from "./strokes.ts";

/** What the page can do with a scene. */
export interface ScrollScene {
  /** From 0 (top of the section) to 1 (its end). */
  setProgress(progress: number): void;
  setRunning(running: boolean): void;
  dispose(): void;
}

export const WHITE = [0.95, 0.97, 0.95] as const;
export const YELLOW = [1, 0.85, 0.35] as const;
export const PINK = [0.96, 0.66, 0.7] as const;
export const CODE_FONT = '500 1px "JetBrains Mono Variable"';
export const HAND_FONT = '700 1px "Shantell Sans Variable"';
/** Advance of the code font at a size of 1. */
export const CHAR = 0.6;
export const LINE_HEIGHT = 1.75;
const FOV = 34;
const TAN = Math.tan((FOV * Math.PI) / 360);

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
export const between = (value: number, from: number, to: number) =>
  clamp((value - from) / (to - from));

export function material(
  shader: { vertexShader: string; fragmentShader: string },
  uniforms: Record<string, { value: unknown }> = {},
) {
  // Colours are multiplied by their opacity already, like the page behind expects them.
  return new ShaderMaterial({
    ...shader,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
}

/** Bands along the strokes. The shader cuts their ends round and shows them in time. */
export class Band {
  readonly geometry = new BufferGeometry();
  private readonly position: BufferAttribute;
  private readonly line: BufferAttribute;
  private readonly index: BufferAttribute;
  private vertices = 0;
  private indices = 0;

  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.position = new BufferAttribute(new Float32Array(capacity * 6), 3);
    this.line = new BufferAttribute(new Float32Array(capacity * 8), 4);
    this.index = new BufferAttribute(new Uint32Array(capacity * 6), 1);
    this.geometry.setAttribute("position", this.position);
    this.geometry.setAttribute("aLine", this.line);
    this.geometry.setIndex(this.index);
    this.geometry.setDrawRange(0, 0);
  }

  add(at: Point, along: Point, line: [number, number, number], half: number, joined: boolean) {
    if (this.vertices + 2 > this.capacity * 2) return;
    const [moment, start, end] = line;
    const size = Math.hypot(along.x, along.y) || 1;
    const nx = (-along.y / size) * half;
    const ny = (along.x / size) * half;
    const v = this.vertices;
    this.position.setXYZ(v, at.x + nx, at.y + ny, 0);
    this.position.setXYZ(v + 1, at.x - nx, at.y - ny, 0);
    this.line.setXYZW(v, moment, 1, start, end);
    this.line.setXYZW(v + 1, moment, -1, start, end);
    if (joined) {
      for (const corner of [v - 2, v - 1, v, v, v - 1, v + 1]) {
        this.index.setX(this.indices++, corner);
      }
    }
    this.vertices += 2;
    this.geometry.setDrawRange(0, this.indices);
    for (const attribute of [this.position, this.line, this.index]) attribute.needsUpdate = true;
  }

  static from(strokes: TimedStroke[], half: number): BufferGeometry {
    const band = new Band(strokes.reduce((sum, { points }) => sum + points.length + 2, 0));
    for (const { points, length, from, to } of strokes) {
      const last = points.length - 1;
      const direction = (a: number, b: number): Point => {
        const [p, q] = [points[clamp(a, 0, last)] as Point, points[clamp(b, 0, last)] as Point];
        return { x: q.x - p.x, y: q.y - p.y };
      };
      const total = length / half + 2;
      points.forEach((point, i) => {
        const along = direction(i - 1, i + 1);
        const size = Math.hypot(along.x, along.y) || 1;
        const done = 1 + (i / last) * (total - 2);
        const moment = from + (i / last) * (to - from);
        const beyond = (sign: number) => ({
          x: point.x + (sign * along.x * half) / size,
          y: point.y + (sign * along.y * half) / size,
        });
        if (i === 0) band.add(beyond(-1), along, [from, 0, total], half, false);
        band.add(point, along, [moment, done, total - done], half, true);
        if (i === last) band.add(beyond(1), along, [to, total, 0], half, true);
      });
    }
    return band.geometry;
  }
}

/** Text drawn once into a texture; `size` is the height of an em in the scene. */
export function textMesh(
  lines: string[],
  font: string,
  color: string,
  size: number,
  lineHeight: number,
) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas");
  const measure = (pixels: number) => {
    context.font = font.replace("1px", `${pixels}px`);
    return Math.max(...lines.map((line) => context.measureText(line).width));
  };
  const pixels = Math.min(130, (130 * 4000) / measure(130));
  canvas.width = Math.ceil(measure(pixels) + pixels * 0.4);
  canvas.height = Math.ceil(lines.length * lineHeight * pixels);
  context.font = font.replace("1px", `${pixels}px`);
  context.fillStyle = color;
  context.textBaseline = "middle";
  lines.forEach((line, row) => {
    context.fillText(line, 0, (row + 0.5) * lineHeight * pixels);
  });
  const texture = new CanvasTexture(canvas);
  texture.premultiplyAlpha = true;
  const width = (canvas.width / pixels) * size;
  const height = lines.length * lineHeight * size;
  const surface = material(shaders.textShader, {
    uText: { value: texture },
    uShown: { value: 1 },
    uFade: { value: 1 },
    uOpacity: { value: 1 },
    uFocus: { value: new Vector3() },
  });
  const mesh = new Mesh(new PlaneGeometry(width, height), surface);
  return { mesh, texture, surface, width, height };
}

const SPECKS = 420;
const MOTES = 70;

/** Chalk dust that falls from the tip, and motes that float in front of the board. */
class Dust {
  private readonly position = new BufferAttribute(new Float32Array(SPECKS * 3), 3);
  private readonly speck = new BufferAttribute(new Float32Array(SPECKS * 2), 2);
  private readonly speed = new Float32Array(SPECKS * 3);
  private readonly life = new Float32Array(SPECKS);
  private next = MOTES;
  readonly surface = material(shaders.dustShader, { uScale: { value: 1 } });
  readonly points: Points;

  constructor() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", this.position);
    geometry.setAttribute("aSpeck", this.speck);
    this.points = new Points(geometry, this.surface);
    this.points.frustumCulled = false;
  }

  fall(at: Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      const s = this.next++;
      if (this.next >= SPECKS) this.next = MOTES;
      const spread = () => (Math.random() - 0.5) * 0.35;
      this.position.setXYZ(s, at.x + spread(), at.y + spread(), 0.05 + Math.random() * 0.2);
      this.speed.set(
        [(Math.random() - 0.5) * 2.4, Math.random() * 1.6, Math.random() * 1.6],
        s * 3,
      );
      this.life[s] = 0.7 + Math.random() * 1.1;
      this.speck.setX(s, 0.025 + Math.random() ** 3 * 0.09);
    }
  }

  step(seconds: number, now: number, centre: Vector3, reach: number) {
    for (let s = 0; s < MOTES; s++) {
      const a = s * 2.399;
      const r = reach * Math.sqrt((s + 0.5) / MOTES) * 1.3;
      const x = Math.cos(a + now * 0.02) * r + Math.sin(now * 0.3 + s) * 0.3;
      const y = Math.sin(a + now * 0.02) * r + Math.sin(now * 0.23 + s * 2) * 0.3;
      this.position.setXYZ(s, centre.x + x, centre.y + y, 0.6 + ((s * 7) % 11) * 0.09 * reach);
      this.speck.setXY(s, 0.03 + (s % 5) * 0.012, 0.1 + 0.12 * Math.sin(now * 0.7 + s * 3) ** 2);
    }
    for (let s = MOTES; s < SPECKS; s++) {
      const life = (this.life[s] ?? 0) - seconds;
      this.life[s] = life;
      this.speck.setY(s, clamp(life * 1.4) * 0.8);
      if (life <= 0) continue;
      const v = s * 3;
      this.speed[v + 1] = (this.speed[v + 1] ?? 0) - 7 * seconds;
      this.position.setXYZ(
        s,
        this.position.getX(s) + (this.speed[v] ?? 0) * seconds,
        this.position.getY(s) + (this.speed[v + 1] ?? 0) * seconds,
        this.position.getZ(s) + (this.speed[v + 2] ?? 0) * seconds,
      );
    }
    this.position.needsUpdate = true;
    this.speck.needsUpdate = true;
  }
}

export const scaled = ({ points, length }: Stroke, size: number, x: number, y: number): Stroke => ({
  length: length * size,
  points: points.map((point) => ({ x: x + point.x * size, y: y + point.y * size })),
});
/** SVG paths point down, the scene points up. */
export const drawn = (path: string, x: number, y: number, size: number): Stroke => {
  const { points, length } = samplePath(path);
  const up = points.map((point) => ({ x: point.x, y: -point.y }));
  return scaled({ points: up, length }, size, x, y);
};

/** Something on the board that can be shown in time, faded and taken away. */
export interface ChalkLine {
  now: { value: number };
  opacity: { value: number };
  remove(): void;
}

/** Where the hand is, how firmly it goes there, and whether the chalk touches the board. */
export interface Hand {
  firm: number;
  writing: boolean;
  /** Size of the stick; 1 fits the title. */
  size: number;
}

export async function createStage(canvas: HTMLCanvasElement) {
  await Promise.all([CODE_FONT, HAND_FONT].map((font) => document.fonts.load(font, "abcğış01")));

  const renderer = new WebGLRenderer({ canvas, alpha: false, antialias: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
  const textures: CanvasTexture[] = [];
  const flat = (mesh: Mesh | Points, order: number) => {
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };

  const light = new Vector2();
  const green = new Vector3();
  const board = material(shaders.boardShader, {
    uLight: { value: light },
    uReach: { value: 10 },
    uBoard: { value: green },
  });
  // The page decides the green; it differs between the light and the dark theme.
  const paint = () => {
    const { backgroundColor } = getComputedStyle(canvas.closest(".opening") ?? canvas);
    const parts = backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/)?.slice(1) ?? [20, 81, 63];
    green.fromArray(parts.map((part) => Number(part) / 255));
    // What shows for the moment before the first frame.
    renderer.setClearColor(new Color().setRGB(green.x, green.y, green.z), 1);
  };
  const theme = matchMedia("(prefers-color-scheme: dark)");
  paint();
  // Wider than any view: in a low window the map is looked at from far away.
  const wall = new Mesh(new PlaneGeometry(500, 400), board);
  wall.position.y = -14;
  flat(wall, 0);

  const remove = (mesh: Mesh) => () => {
    scene.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as ShaderMaterial).dispose();
  };
  const chalkLine = (strokes: TimedStroke[], half: number, color: readonly number[]): ChalkLine => {
    const line = { now: { value: -1 }, opacity: { value: 1 } };
    const surface = material(shaders.strokeShader, {
      uNow: line.now,
      uOpacity: line.opacity,
      uColor: { value: new Vector3(...color) },
    });
    const mesh = new Mesh(Band.from(strokes, half), surface);
    flat(mesh, 2);
    return { ...line, remove: remove(mesh) };
  };
  const write = (lines: string[], font: string, color: string, size: number, height: number) => {
    const text = textMesh(lines, font, color, size, height);
    text.texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    textures.push(text.texture);
    flat(text.mesh, 1);
    const { uShown, uOpacity } = text.surface.uniforms as Record<string, { value: number }>;
    return {
      ...text,
      now: uShown as { value: number },
      opacity: uOpacity as { value: number },
      remove: () => {
        remove(text.mesh)();
        text.texture.dispose();
      },
    };
  };

  const shadow = material(shaders.shadowShader, {
    uFrom: { value: new Vector2() },
    uTo: { value: new Vector2(1, 1) },
    uLift: { value: 0 },
  });
  const shade = new Mesh(new PlaneGeometry(16, 16), shadow);
  flat(shade, 3);

  const profile = [
    [0, 0],
    [0.13, 0.01],
    [0.24, 0.08],
    [0.29, 0.22],
    [0.3, 0.5],
    [0.33, 3.5],
    [0.31, 3.6],
    [0.24, 3.66],
    [0, 3.68],
  ].map(([x, y]) => new Vector2(x, y));
  const stick = new Mesh(
    new LatheGeometry(profile, 48),
    new ShaderMaterial({ ...shaders.chalkShader, transparent: true, depthTest: false }),
  );
  stick.frustumCulled = false;
  flat(stick, 4);
  const dust = new Dust();
  flat(dust.points, 5);

  /** What the camera looks at, and where it stands. */
  const look = new Vector3();
  const place = new Vector3(0, 0, 20);
  const tip = new Vector3(9, -5, 14);
  const target = new Vector3();
  const axis = new Vector3(0.5, 0.45, 0.75).normalize();
  const lean = new Quaternion();
  const UP = new Vector3(0, 1, 0);

  const hold = ({ firm, writing, size: wanted }: Hand, seconds: number) => {
    const from = tip.clone();
    tip.lerp(target, 1 - Math.exp(-seconds * firm));
    const moved = tip.distanceTo(from);
    if (writing && moved > 0.01) dust.fall(tip, Math.min(5, Math.ceil(moved * 5)));

    // The stick trails behind the hand a little.
    const drag = clamp(1 / (seconds * 60 || 1), 0, 1) * 0.5;
    axis.x += (0.5 - clamp((tip.x - from.x) * drag, -0.3, 0.3) - axis.x) * 0.2;
    axis.y += (0.45 - clamp((tip.y - from.y) * drag, -0.3, 0.3) - axis.y) * 0.2;
    axis.z = 0.75;
    const way = axis.clone().normalize();
    stick.position.copy(tip);
    stick.quaternion.copy(lean.setFromUnitVectors(UP, way));
    stick.scale.setScalar(stick.scale.x + (wanted - stick.scale.x) * (1 - Math.exp(-seconds * 6)));

    const size = stick.scale.x;
    shade.position.set(tip.x, tip.y, 0);
    shade.scale.setScalar(size);
    const { uFrom, uTo, uLift } = shadow.uniforms as Record<string, { value: unknown }>;
    const cast = { x: 0.5, y: -0.75 };
    (uFrom as { value: Vector2 }).value.set(tip.x + cast.x * tip.z, tip.y + cast.y * tip.z);
    const end = tip.z + way.z * 3.6 * size;
    (uTo as { value: Vector2 }).value.set(
      tip.x + way.x * 3.6 * size + cast.x * end,
      tip.y + way.y * 3.6 * size + cast.y * end,
    );
    (uLift as { value: number }).value = tip.z;
  };

  let progress = 0;
  let shown = 0;
  let clock = 0;
  let before = 0;
  let slow = 0;
  let running = false;
  let ratio = Math.min(2, window.devicePixelRatio || 1);
  let update: (shown: number, seconds: number, clock: number) => Hand = () => ({
    firm: 1,
    writing: false,
    size: 1,
  });

  const frame = (time: number) => {
    const elapsed = before ? (time - before) / 1000 : 0;
    before = time;
    const seconds = Math.min(0.05, elapsed);
    // Weak graphics get fewer pixels instead of fewer frames.
    slow = elapsed > 0.026 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 25 && ratio > 1) {
      ratio = Math.max(1, ratio * 0.7);
      slow = 0;
      resize();
    }
    clock += seconds;
    shown += (progress - shown) * (1 - Math.exp(-seconds * 9));
    const hand = update(shown, seconds, clock);
    camera.position.copy(place);
    camera.lookAt(look);
    light.set(look.x - place.z * 0.12, look.y + place.z * 0.12);
    (board.uniforms.uReach as { value: number }).value = place.z * 0.62 + 2;
    hold(hand, seconds);
    dust.step(seconds, clock, look, place.z * 0.4);
    renderer.render(scene, camera);
  };

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    (dust.surface.uniforms.uScale as { value: number }).value = (height * ratio) / 2 / TAN;
  }
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  resize();

  const listeners = new AbortController();
  const { signal } = listeners;
  theme.addEventListener("change", paint, { signal });

  return {
    camera,
    look,
    place,
    tip,
    target,
    flat,
    write,
    chalkLine,
    signal,
    /** Half the height of the view at a distance of 1. */
    half: TAN,
    /** Distance from which a box fills the given share of the view. */
    distanceFor(width: number, height: number, share: number) {
      return Math.max(height, width / camera.aspect) / share / 2 / TAN;
    },
    /** The point of the board under a point of the view, both from -1 to 1. */
    onBoard(x: number, y: number): Point {
      const ray = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position);
      const t = -camera.position.z / ray.z;
      return { x: camera.position.x + ray.x * t, y: camera.position.y + ray.y * t };
    },
    start(next: typeof update): ScrollScene {
      update = next;
      return {
        setProgress(value) {
          progress = value;
        },
        setRunning(value) {
          if (value === running) return;
          running = value;
          before = 0;
          renderer.setAnimationLoop(running ? frame : null);
        },
        dispose() {
          listeners.abort();
          sizes.disconnect();
          renderer.setAnimationLoop(null);
          scene.traverse((object) => {
            if (!(object instanceof Mesh || object instanceof Points)) return;
            object.geometry.dispose();
            (object.material as ShaderMaterial).dispose();
          });
          for (const texture of textures) texture.dispose();
          renderer.dispose();
        },
      };
    },
  };
}

interface Stop {
  at: number;
  look: [number, number, number];
  from: [number, number, number];
}
/** Puts the camera between two stops. */
export function flyBetween(stops: Stop[], p: number, look: Vector3, place: Vector3) {
  const next = Math.max(
    1,
    stops.findIndex((stop) => stop.at >= p),
  );
  const [a, b] = [stops[next - 1], stops[next]];
  if (!a || !b) return;
  const t = ease(between(p, a.at, b.at));
  look.set(...a.look).lerp(new Vector3(...b.look), t);
  place.set(...a.from).lerp(new Vector3(...b.from), t);
}
