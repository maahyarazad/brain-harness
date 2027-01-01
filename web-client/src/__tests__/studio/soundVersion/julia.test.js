import { expect, test } from "vitest";
import module, { liveJulia as base } from "../../../studio/visualizations/julia/sound.js";
import { play, soundVersionTests, sum, values } from "./suite.js";

/** n + 1 points on the edge of the Mandelbrot set's heart, once around. */
const edge = (n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = -Math.PI + (i / n) * 2 * Math.PI;
  return [Math.cos(a) / 2 - Math.cos(2 * a) / 4, Math.sin(a) / 2 - Math.sin(2 * a) / 4];
});
const EDGE = edge(1000);
/** The same as [direction from 0, distance from 0], in the order of the directions. */
const HEART = edge(20000).map(([x, y]) => [Math.atan2(y, x), Math.hypot(x, y)]).sort((p, q) => p[0] - q[0]);
const direction = ({ values: v }) => Math.atan2(v.cIm, v.cRe);
/** How far out c is: 1 is on that edge, more is outside. */
function size(t) {
  const at = direction(t);
  let [lo, hi] = [0, HEART.length - 1];
  while (hi - lo > 1) {
    const middle = (lo + hi) >> 1;
    if (HEART[middle][0] < at) lo = middle;
    else hi = middle;
  }
  return Math.hypot(t.values.cRe, t.values.cIm) / HEART[lo][1];
}
/** How far c has gone round, in radians; the trembling goes back and forth, so it hardly counts. */
const round = (trace) => trace.reduce((sum, t, i) => sum + (i ? Math.atan2(Math.sin(direction(t) - direction(trace[i - 1])), Math.cos(direction(t) - direction(trace[i - 1]))) : 0), 0);

soundVersionTests({
  module,
  base,
  restarts: ["iterations"],
  calm(now, before) {
    expect(size(now)).toBeCloseTo(1.035, 2);
    expect(round([before, now])).toBeGreaterThan(0);
    expect(round([before, now]) * 60).toBeLessThan((1.5 * 2 * Math.PI) / 120); // the way is not a circle: up to 1.34 times
  },
  parts: {
    bass: [(trace) => 1.035 - sum(trace.map(size)) / trace.length, 0.015], // inwards, on average
    mid: [round, 0.6],
    treble: [(trace) => Math.max(1.036, ...trace.map(size)), 0.003], // only the trembling leads farther out
  },
  within(now) {
    // Between 0.965 and 1.035 times the edge, which is at most 0.75 from 0, and the trembling of 0.0085 in both directions.
    const { cRe, cIm } = now.values;
    const away = Math.min(...EDGE.map(([x, y]) => Math.hypot(cRe - x, cIm - y)));
    expect(away).toBeLessThan(0.035 * 0.75 + 0.0085 * Math.SQRT2 + 0.001);
  },
});

test("once around in two minutes", () => {
  expect(round(play(module, base, [["silence", 120]]).trace)).toBeCloseTo(2 * Math.PI, 1);
});

test("it uses at most 200 repetitions, and keeps the original's view and quality", () => {
  const { trace } = play(module, base, [["silence", 1]]);
  expect(new Set(values(trace, "iterations"))).toEqual(new Set([200]));
  expect(module.defaultView).toEqual(base.defaultView);
  expect(module.validateView).toBe(base.validateView);
  expect(module.quality).toBe(base.quality);
  expect(new Set(trace.map((t) => t.view))).toEqual(new Set([trace[0].view]));
});
