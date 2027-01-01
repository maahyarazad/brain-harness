import { expect, test } from "vitest";
import module from "../../../studio/visualizations/life/sound.js";
import base from "../../../studio/visualizations/life/index.js";
import { lifeStep, parseRule } from "../../../studio/visualizations/life/kernel.js";
import { play, soundVersionTests, sum } from "./suite.js";

const points = (trace) => trace.map((t) => t.inject.flat().length);

soundVersionTests({
  module,
  base,
  restarts: ["size", "density"],
  calm({ steps, inject }) {
    expect(steps).toBeLessThanOrEqual(1);
    expect([0, 5]).toContain(inject.flat().length);
  },
  parts: {
    bass: [(trace) => sum(points(trace).filter((n) => n >= 15)), 300],
    mid: [(trace) => sum(trace.map((t) => t.steps)), 100],
    treble: [(trace) => sum(points(trace).filter((n) => n <= 10)), 100],
  },
  within({ steps, inject }) {
    expect(steps).toBeLessThanOrEqual(1);
    expect(inject.flat().length).toBeLessThanOrEqual(40);
  },
});

test("6 generations a second in silence, up to 30 with music", () => {
  const generations = (sound, values) => sum(play(module, base, [[sound, 20]], { values }).trace.slice(600).map((t) => t.steps)) / 10;
  expect(generations("silence")).toBeCloseTo(6, 0);
  expect(generations("mid", { mid: 3 })).toBeGreaterThan(28);
  expect(generations("mid", { mid: 3 })).toBeLessThanOrEqual(30);
});

test("at most 200 new cells in any second, however loud", () => {
  const { trace } = play(module, base, [["all", 20]], { values: { bass: 3, mid: 3, treble: 3 } });
  const n = points(trace);
  for (let i = 0; i + 60 <= n.length; i++) expect(sum(n.slice(i, i + 60))).toBeLessThanOrEqual(200);
});

test("the cells are where they should be: a group that grows, and a glider that flies", () => {
  const W = 64;
  const H = 48;
  const cells = (points) => points.map(({ x, y }) => [x * W - 0.5, y * H - 0.5]);
  const live = (points) => {
    let grid = new Uint8Array(W * H);
    for (const [x, y] of cells(points)) {
      expect(Number.isInteger(+x.toFixed(6)) && Number.isInteger(+y.toFixed(6))).toBe(true);
      grid[Math.round(y) * W + Math.round(x)] = 1;
    }
    return (steps) => {
      let next = new Uint8Array(W * H);
      for (let i = 0; i < steps; i++) {
        lifeStep(grid, next, W, H, parseRule("B3/S23"), true);
        [grid, next] = [next, grid];
      }
      return sum([...grid]);
    };
  };
  const first = (sound) => play(module, base, [[sound, 12]], { values: { size: W, treble: 0.5 } }).trace.find((t) => t.inject.length).inject.flat();
  const glider = first("treble");
  expect(glider).toHaveLength(5);
  expect(live(glider)(80)).toBe(5);
  const group = first("silence");
  expect(group).toHaveLength(5);
  expect(live(group)(80)).toBeGreaterThan(20);
});
