import { expect, test } from "vitest";
import module from "../../../studio/visualizations/lorenz/sound.js";
import base from "../../../studio/visualizations/lorenz/index.js";
import { play, soundVersionTests, sum, values } from "./suite.js";

const TAU = 2 * Math.PI;
const turned = (trace) => sum(trace.map((t, i) => (i ? (t.view.yaw - trace[i - 1].view.yaw + TAU) % TAU : 0)));

soundVersionTests({
  module,
  base,
  restarts: ["x0", "y0", "z0", "separation", "trail"],
  calm(now, before) {
    expect(now.values.rho).toBeCloseTo(28, 0);
    expect(now.steps).toBeLessThanOrEqual(4);
    expect(turned([before, now]) * 60).toBeCloseTo(TAU / 50, 1);
  },
  parts: {
    bass: [(trace) => Math.max(...values(trace, "rho")), 8],
    mid: [turned, 3],
    treble: [(trace) => sum(trace.map((t) => t.steps)), 150],
  },
  within(now) {
    expect(now.values.rho).toBeLessThanOrEqual(45);
    expect(now.values.rho).toBeGreaterThanOrEqual(28);
    expect(now.steps).toBeLessThanOrEqual(6);
  },
});

test("while the visitor drags, the view is theirs; it goes on from where they let go", () => {
  const { trace } = play(module, base, [["silence", 3]], {
    before(inst, i) {
      if (i === 60) inst.pointer({ type: "down", x: 1, y: 1, button: 0 });
      if (i === 120) inst.pointer({ type: "up", x: 1, y: 1, button: 0 });
    },
  });
  expect(turned(trace.slice(0, 60))).toBeGreaterThan(0.1);
  expect(turned(trace.slice(60, 120))).toBe(0);
  expect(turned(trace.slice(119))).toBeGreaterThan(0.1);
});

test("once round in 50 s", () => {
  expect(turned(play(module, base, [["silence", 50]]).trace)).toBeCloseTo(TAU, 1);
});
