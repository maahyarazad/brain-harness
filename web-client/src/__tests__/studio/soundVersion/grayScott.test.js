import { expect, test } from "vitest";
import module from "../../../studio/visualizations/grayScott/sound.js";
import base from "../../../studio/visualizations/grayScott/index.js";
import { play, soundVersionTests, sum, values } from "./suite.js";

const points = (trace) => trace.map((t) => t.inject.flat().length);
/** How far the kill rate is over the line from "Maze stripes" to "Coral"; "Mitosis" lies 0.0064 over it. */
const overStripes = ({ feed, kill }) => kill - (0.057 + ((feed - 0.029) * 0.005) / 0.0255);
const stripes = (trace) => -sum(values(trace, "feed")) / trace.length;

soundVersionTests({
  module,
  base,
  restarts: ["size"],
  calm({ values: v, inject }) {
    expect(v.feed).toBeGreaterThan(0.0305);
    expect(v.feed).toBeLessThan(0.055);
    expect(overStripes(v)).toBeGreaterThan(0);
    expect(overStripes(v)).toBeLessThan(0.0025);
    expect([0, 1, 14]).toContain(inject.flat().length); // 14 to begin with
  },
  parts: {
    bass: [(trace) => points(trace).filter((n) => n > 1 && n < 14).length, 10],
    mid: [stripes, 0.005],
    treble: [(trace) => points(trace).filter((n) => n === 1).length, 20],
  },
  within({ values: v, inject }) {
    expect(v.feed).toBeGreaterThanOrEqual(0.025);
    expect(v.feed).toBeLessThanOrEqual(0.06);
    expect(v.kill).toBeGreaterThanOrEqual(0.056);
    expect(v.kill).toBeLessThanOrEqual(0.065);
    expect(inject.flat().length).toBeLessThanOrEqual(17);
  },
});

test("spots to begin with, and then in silence one every 20 s, inside the picture", () => {
  const { trace } = play(module, base, [["silence", 65]]);
  const at = trace.flatMap((t, i) => (t.inject.length ? [i] : []));
  expect(at).toHaveLength(4);
  expect(at[0]).toBe(0);
  expect(at[2] - at[1]).toBeGreaterThan(19 * 60);
  expect(points(trace).filter(Boolean)).toEqual([14, 1, 1, 1]);
  for (const { x, y } of trace.flatMap((t) => t.inject.flat())) for (const v of [x, y]) expect(v > 0 && v < 1).toBe(true);
});
