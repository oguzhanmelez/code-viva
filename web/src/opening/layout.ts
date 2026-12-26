/** Where the files of a project stand on the board: one ring per folder, one dot per file. */

export interface MapFile {
  path: string;
  size: number;
}
export interface Dot {
  path: string;
  x: number;
  y: number;
  r: number;
}
export interface Ring {
  /** The folder; "." for files at the top of the project. */
  path: string;
  x: number;
  y: number;
  r: number;
  dots: Dot[];
}

const MAX_RINGS = 20;
const SPLIT_FROM = 5;
const TURN = Math.PI * (3 - Math.sqrt(5));

const folderAt = (path: string, depth: number) =>
  path.split("/").slice(0, -1).slice(0, depth).join("/") || ".";

/** Folders that say something: a folder that holds nearly everything is opened up. */
export function groupFiles(files: MapFile[]): Map<string, MapFile[]> {
  let groups = new Map([[".", { depth: 0, files }]]);
  for (;;) {
    const open = [...groups]
      .map(([path, group]) => {
        const parts = Map.groupBy(group.files, (file) => folderAt(file.path, group.depth + 1));
        return { path, group, parts };
      })
      .filter(({ path, group, parts }) => {
        const splits = parts.size > 1 || !parts.has(path);
        return splits && group.files.length > SPLIT_FROM;
      })
      .sort((a, b) => b.group.files.length - a.group.files.length)
      .find(({ parts }) => groups.size - 1 + parts.size <= MAX_RINGS);
    if (!open) break;
    const next = new Map(groups);
    next.delete(open.path);
    for (const [path, own] of open.parts) {
      // Files directly in the folder stay together and cannot be opened again.
      const depth = path === open.path ? 99 : open.group.depth + 1;
      next.set(path, { depth, files: own });
    }
    groups = next;
  }
  return new Map([...groups].map(([path, group]) => [path, group.files]));
}

/** Puts circles next to each other, the first in the middle. `wide` stretches the cloud. */
function pack(radii: number[], gap: number, wide = 1): { x: number; y: number }[] {
  const placed: { x: number; y: number; r: number }[] = [];
  let reach = 0;
  for (const r of radii) {
    const step = Math.max(0.08, r * 0.35);
    // Smaller circles may still fit between the larger ones, but the middle is long full.
    for (let k = Math.floor((reach / step) ** 2); ; k++) {
      const far = step * Math.sqrt(k);
      const x = Math.cos(k * TURN) * far * wide;
      const y = Math.sin(k * TURN) * far;
      // Squares instead of roots: this runs a million times for a large project.
      const free = placed.every(
        (other) => (other.x - x) ** 2 + (other.y - y) ** 2 >= (other.r + r + gap) ** 2,
      );
      if (free) {
        placed.push({ x, y, r });
        reach = Math.max(reach, far * 0.6);
        break;
      }
    }
  }
  return placed;
}

const LARGEST = 0.95;

export function layoutMap(files: MapFile[], wide = 1.25): { rings: Ring[]; w: number; h: number } {
  const biggest = Math.max(1, ...files.map((file) => file.size));
  const radius = (size: number) => 0.2 + (LARGEST - 0.2) * Math.sqrt(size / biggest);
  const inner = [...groupFiles(files)]
    .map(([path, own]) => {
      const sorted = [...own].sort((a, b) => b.size - a.size);
      const radii = sorted.map((file) => radius(file.size));
      const spots = pack(radii, 0.16);
      const dots = sorted.map((file, i) => ({
        path: file.path,
        x: spots[i]?.x ?? 0,
        y: spots[i]?.y ?? 0,
        r: radii[i] ?? 0,
      }));
      return { path, dots, r: Math.max(...dots.map((d) => Math.hypot(d.x, d.y) + d.r)) + 0.55 };
    })
    .sort((a, b) => b.r - a.r);
  const spots = pack(
    inner.map(({ r }) => r),
    1.1,
    wide,
  );
  const placed = inner.map((ring, i) => ({ ...ring, x: spots[i]?.x ?? 0, y: spots[i]?.y ?? 0 }));
  const edge = (pick: (ring: Ring) => number) => placed.map(pick);
  const [l, r] = [Math.min(...edge((c) => c.x - c.r)), Math.max(...edge((c) => c.x + c.r))];
  const [b, t] = [Math.min(...edge((c) => c.y - c.r)), Math.max(...edge((c) => c.y + c.r))];
  const rings = placed.map((ring) => {
    const x = ring.x - (l + r) / 2;
    const y = ring.y - (b + t) / 2;
    const dots = ring.dots.map((dot) => ({ ...dot, x: dot.x + x, y: dot.y + y }));
    return { ...ring, x, y, dots };
  });
  return { rings, w: r - l, h: t - b };
}
