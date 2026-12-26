import { expect, test } from "vitest";
import { penAt, samplePath, schedule, writeLines } from "../../web/src/opening/strokes.ts";

test("follows lines and curves from start to end", () => {
  const { points, length } = samplePath("M0 0 L30 40 C30 60 30 80 30 100");
  expect(points[0]).toEqual({ x: 0, y: 0 });
  expect(points.at(-1)).toEqual({ x: 30, y: 100 });
  expect(length).toBeCloseTo(110);
});

test.each([
  ["Tahtaya", "kalk."],
  ["Take the", "chalk."],
])("writes %s %s within its box, one stroke after the other", (...title) => {
  const { strokes, height } = writeLines(title);
  for (const { x, y } of strokes.flatMap(({ points }) => points)) {
    expect(Math.abs(x)).toBeLessThan(0.52);
    expect(Math.abs(y)).toBeLessThan(height / 2 + 0.03);
  }
  const timed = schedule(strokes, 1, 3);
  expect(timed[0]?.from).toBe(1);
  expect(timed.at(-1)?.to).toBeCloseTo(3);
  const first = timed[0];
  expect(penAt(timed, 0).lift).toBe(1);
  expect(penAt(timed, 1)).toEqual({ ...first?.points[0], lift: 0 });
  expect(penAt(timed, 9)).toEqual({ ...timed.at(-1)?.points.at(-1), lift: 1 });
  expect(() => writeLines(["Z"])).toThrow("Z");
});
