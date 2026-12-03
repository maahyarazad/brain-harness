// The fluid's hook for other modules (specs/006-sync-audio-visual contracts/audio-fluid-module.md §3, task T012):
// an empty start with `opening: false`, and splats added with inject(). The fluid's own tests are unchanged.
import { afterEach, expect, test } from "vitest";
import fluid from "../../studio/visualizations/fluid/index.js";
import { createFluidInstance } from "../../studio/visualizations/fluid/gpu.js";
import { openGpu } from "../../studio/visualizations/_shared/gpu/index.js";
import { withQuality } from "../../studio/core/quality.js";
import { defaultsOf, validateConfig } from "../../studio/core/knobs.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";

const module = withQuality(fluid);
let live = [];

function start(options) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 192;
  const base = defaultsOf(module);
  const cfg = validateConfig(module, { ...base, seed: 1, values: { ...base.values, quality: "low" } }).config;
  const handle = createModuleContext({ seed: 1, dpr: 1 });
  const gpu = openGpu(canvas, { need: ["halfFloatTarget"], ctx: handle.ctx });
  expect(gpu, "this browser can run the fluid").toBeTruthy();
  const inst = createFluidInstance(canvas, gpu, cfg, handle.ctx, options);
  live.push({ inst, handle });
  return inst;
}

afterEach(() => {
  for (const { inst, handle } of live) {
    inst.destroy();
    handle.dispose();
  }
  live = [];
});

const totalDye = (inst) => {
  const { dye } = inst.__debug.readState();
  let s = 0;
  for (let i = 0; i < dye.length; i += 4) s += dye[i] + dye[i + 1] + dye[i + 2];
  return s;
};

/** Ink of any colour near (u, v), v counted from the bottom as the texture stores it. */
function inkNear(inst, u, v, radius = 3) {
  const { dye, dyeSize } = inst.__debug.readState();
  const cx = Math.floor(u * dyeSize.w);
  const cy = Math.floor(v * dyeSize.h);
  let best = 0;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= dyeSize.w || y >= dyeSize.h) continue;
      const i = (y * dyeSize.w + x) * 4;
      best = Math.max(best, dye[i], dye[i + 1], dye[i + 2]);
    }
  }
  return best;
}

test("opening: false starts empty, and reset() stays empty", () => {
  const inst = start({ opening: false });
  expect(totalDye(inst)).toBe(0);
  inst.step();
  expect(totalDye(inst)).toBe(0);
  inst.reset();
  inst.step();
  expect(totalDye(inst)).toBe(0);
});

test("inject() adds ink where the splat is, at the next step", () => {
  const inst = start({ opening: false });
  inst.inject([{ x: 0.5, y: 0.25, dx: 0, dy: 0.02, color: [1, 0.5, 0.2], gain: 8, radiusScale: 1.8 }]);
  inst.step();
  expect(inkNear(inst, 0.5, 0.25)).toBeGreaterThan(0.05);
  expect(inkNear(inst, 0.1, 0.9)).toBeLessThan(0.01);
});

test("the default is unchanged: the opening scene is there", () => {
  const inst = start();
  expect(totalDye(inst)).toBeGreaterThan(0);
});
