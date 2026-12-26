import { expect, it } from "vitest";
import { groupFiles, layoutMap } from "../../web/src/opening/layout.ts";

const files = [
  ...Array.from({ length: 30 }, (_, i) => ({ path: `src/core/f${i}.ts`, size: 400 * i })),
  ...Array.from({ length: 12 }, (_, i) => ({ path: `src/web/f${i}.ts`, size: 9000 })),
  { path: "src/index.ts", size: 10 },
  { path: "vite.config.ts", size: 800 },
];

it("opens a folder that holds nearly everything", () => {
  expect([...groupFiles(files).keys()].sort()).toEqual([".", "src", "src/core", "src/web"]);
});

it("puts every file inside its ring, without touching another", () => {
  const { rings, w, h } = layoutMap(files);
  const dots = rings.flatMap((ring) => ring.dots.map((dot) => ({ ...dot, ring })));
  expect(dots.map(({ path }) => path).sort()).toEqual(files.map(({ path }) => path).sort());
  for (const [i, a] of dots.entries()) {
    expect(Math.hypot(a.x - a.ring.x, a.y - a.ring.y) + a.r).toBeLessThan(a.ring.r);
    for (const b of dots.slice(i + 1)) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
    }
  }
  for (const ring of rings) {
    expect(Math.abs(ring.x) + ring.r).toBeLessThanOrEqual(w / 2 + 0.001);
    expect(Math.abs(ring.y) + ring.r).toBeLessThanOrEqual(h / 2 + 0.001);
  }
});

it("stays quick for the largest map", () => {
  const many = Array.from({ length: 400 }, (_, i) => ({ path: `src/a${i % 9}/f${i}.ts`, size: i }));
  const started = performance.now();
  layoutMap(many);
  expect(performance.now() - started).toBeLessThan(500);
});
