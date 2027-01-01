// How sharp the pictures of a fractal are that changes with every frame.
import { expect, test } from "vitest";
import { createPace, FACTORS } from "../../../studio/visualizations/mandelbrot/pace.js";

/** Shows `n` pictures on a card that can do `limit` (factor) in time; gives the factors of all. */
function run(pace, n, limit) {
  return Array.from({ length: n }, () => {
    const { factor } = pace;
    if (factor < limit) pace.late();
    else pace.good();
    return factor;
  });
}

test("it begins with a quarter of the samples, and is sharp within a second on a quick card", () => {
  const pace = createPace();
  expect(pace.factor).toBe(2);
  expect(run(pace, 60, 1).at(-1)).toBe(1);
  expect(new Set(run(pace, 10000, 1))).toEqual(new Set([1]));
});

test("a slow card gets as many samples as it can do, and is tried with more ever more seldom", () => {
  const pace = createPace();
  const first = run(pace, 600, 2);
  expect(first.filter((f) => f < 2).length).toBeLessThanOrEqual(9);
  const later = run(pace, 20000, 2);
  expect(new Set(later)).toEqual(new Set([1.6, 2]));
  expect(later.filter((f) => f < 2).length).toBeLessThan(30);
});

test("one late picture in twenty changes nothing, one in five makes them coarser", () => {
  const pace = createPace();
  run(pace, 100, 1);
  for (let i = 0; i < 2000; i++) i % 20 ? pace.good() : pace.late();
  expect(pace.factor).toBe(1);
  for (let i = 0; i < 100; i++) i % 5 ? pace.good() : pace.late();
  expect(pace.factor).toBeGreaterThan(1);
});

test("it never leaves the list", () => {
  const pace = createPace();
  run(pace, 1000, 99);
  expect(pace.factor).toBe(FACTORS.at(-1));
});
