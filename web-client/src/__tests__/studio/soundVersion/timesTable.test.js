import { expect, test } from "vitest";
import module from "../../../studio/visualizations/timesTable/sound.js";
import base from "../../../studio/visualizations/timesTable/index.js";
import { play, soundVersionTests, values } from "./suite.js";

const growth = (trace) => values(trace, "m").map((m, i, all) => (i ? m - all[i - 1] : 0));
/** How much it grows in most pictures: a beat's push is in fewer than half of them. */
const steadily = (trace) => growth(trace).sort((a, b) => a - b)[trace.length >> 1];
const pushed = (trace) => growth(trace).reduce((sum, d) => sum + Math.max(0, d - steadily(trace)), 0);

soundVersionTests({
  module,
  base,
  calm({ values: v }, { values: before }) {
    expect(v.m - before.m).toBeGreaterThan(0);
    expect(v.m - before.m).toBeLessThan(0.11 / 60 + 1e-4);
    expect(v.opacity).toBeCloseTo(0.45, 1);
  },
  parts: {
    bass: [pushed, 2],
    mid: [(trace) => steadily(trace) * 60, 0.5], // a second
    treble: [(trace) => Math.max(...values(trace, "opacity")), 0.3],
  },
  within({ values: v }, { values: before }) {
    expect(v.m).toBeGreaterThanOrEqual(2);
    expect(v.m).toBeLessThan(302);
    expect(v.m - before.m).toBeLessThan((1.2 + 1.5) / 60 + 1e-9);
    expect(v.opacity).toBeLessThanOrEqual(1);
  },
});

test("a beat pushes it on by up to 0.3 within 0.2 s", () => {
  const { trace } = play(module, base, [["bass", 0.5]], { values: { bass: 3 } });
  const m = values(trace, "m");
  const push = m[12] - m[0] - (12 * 0.1) / 60;
  expect(push).toBeGreaterThan(0.2);
  expect(push).toBeLessThanOrEqual(0.3);
  expect(m[29] - m[13]).toBeCloseTo((16 * 0.1) / 60, 4);
});

test("after N more it is back at 2, and the lines go on where they were", () => {
  const { trace } = play(module, base, [["all", 90]], { values: { bass: 3, mid: 3, N: 60 } });
  const m = values(trace, "m");
  const back = m.findIndex((v, i) => i && v < m[i - 1]);
  expect(back).toBeGreaterThan(0);
  expect(m[back - 1]).toBeGreaterThan(61.9);
  expect(m[back]).toBeLessThan(2.1);
  const end = (k, by) => (((k * by) % 60) / 60) * 2 * Math.PI; // the angle where the line from point k ends
  for (let k = 0; k < 60; k++) {
    const apart = end(k, m[back]) - end(k, m[back - 1]);
    const ordinary = end(k, m[10]) - end(k, m[9]);
    expect(Math.abs(Math.atan2(Math.sin(apart), Math.cos(apart)))).toBeLessThan(Math.abs(Math.atan2(Math.sin(ordinary), Math.cos(ordinary))) * 3 + 0.01);
  }
});
