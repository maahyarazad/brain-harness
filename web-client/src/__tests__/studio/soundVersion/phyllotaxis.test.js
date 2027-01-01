import { expect, test } from "vitest";
import module, { seeds } from "../../../studio/visualizations/phyllotaxis/sound.js";
import { createModuleContext } from "../../../studio/core/moduleContext.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { calls, installCanvasStub, resetCanvasCalls } from "../canvasStub.js";
import { makeCanvas } from "../harness.js";
import { soundVersionTests, values } from "./suite.js";

const most = (key) => (trace) => Math.max(...values(trace, key));

soundVersionTests({
  module,
  base: seeds,
  calm({ values: v }) {
    expect(Math.abs(v.angle - 137.508)).toBeLessThan(0.0405);
    expect(v.dot).toBeCloseTo(3, 1);
    expect(v.glow).toBeLessThan(0.02);
  },
  parts: { bass: [most("dot"), 1], mid: [most("angle"), 0.1], treble: [most("glow"), 0.5] },
  within({ values: v }) {
    expect(v.angle).toBeLessThan(137.508 + 0.04 + 0.25);
    expect(v.dot).toBeLessThanOrEqual(3 * 1.6);
    expect(v.glow).toBeLessThanOrEqual(1);
  },
});

test("it draws at most 1,500 seeds, as large as the picture, and the outer third glows over them", () => {
  installCanvasStub();
  const { ctx } = createModuleContext({ dpr: 1 });
  const at = (w, h, extra) => {
    resetCanvasCalls();
    seeds.create(makeCanvas(w, h), { values: { ...defaultsOf(module).values, angle: 137.5, dot: 3, glow: 0, count: 300, ...extra } }, ctx);
    return calls.filter(([name]) => name === "arc").map(([, x, y, r]) => [x, y, r]);
  };
  expect(module.knobs.find((k) => k.key === "count").max).toBe(1500);
  const dots = at(800, 600);
  expect(dots).toHaveLength(300);
  const far = (list, [cx, cy]) => Math.max(...list.map(([x, y, r]) => Math.hypot(x - cx, y - cy) + r));
  expect(far(dots, [400, 300])).toBeGreaterThan(260);
  expect(far(at(800, 600, { dot: 4.8 }), [400, 300])).toBeLessThan(300);
  expect(far(at(1600, 1200), [800, 600]) / far(dots, [400, 300])).toBeCloseTo(2, 1);
  const lit = at(800, 600, { glow: 1 });
  expect(lit).toHaveLength(400);
  expect(lit.slice(300).map(([x, y]) => [x, y])).toEqual(dots.slice(200).map(([x, y]) => [x, y]));
});
