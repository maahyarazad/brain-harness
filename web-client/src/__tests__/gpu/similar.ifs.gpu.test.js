// The chaos game and the Barnsley fern on the graphics card (contracts/fractals-webgl2.md §2): 65,536 walkers moved by
// the modules' step shaders, their points added up in a float target, and colored with the processor path's formula.
// The random numbers are the GPU's own (a hash of the seed), so the pictures are compared with the processor path's as
// pictures (imageDiff, ink, brightness), as feature 005 compares its random ports, not pixel by pixel.
import { afterAll, afterEach, describe, expect, test } from "vitest";
import chaosGame from "../../studio/visualizations/chaosGame/index.js";
import barnsley from "../../studio/visualizations/barnsley/index.js";
import { configFor, withSweep, drawStatic, settle, finish, imageDiff, gpuPixels, canvasPixels, lose, restore, makeCanvas } from "./gpuHarness.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";
import { nextRounds, MAX_ROUNDS, MAX_WALKERS } from "../../studio/visualizations/_shared/ifs/ifsGpu.js";

const MODULES = [
  ["Chaos game", withSweep(chaosGame)],
  ["Barnsley fern", withSweep(barnsley)],
];
const live = [];
afterEach(() => live.splice(0).forEach(finish));
const draw = async (module, config, options) => {
  const r = await drawStatic(module, config, options);
  live.push(r);
  return r;
};
const BG = [15, 15, 18];
const notes = [];
afterAll(() => console.log(`[ifs] ${notes.join("; ")}`));
const W = 320;
const H = 240;

/** Lit pixels (not the background) and their mean brightness, over the whole canvas. */
function measure(at) {
  let lit = 0;
  let sum = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = at(x, y);
      if (c[0] === BG[0] && c[1] === BG[1] && c[2] === BG[2]) continue;
      lit++;
      sum += c[0] + c[1] + c[2];
    }
  }
  return { lit, brightness: lit ? sum / lit / 3 : 0 };
}

async function compare(module, config) {
  const gpu = await draw(module, config);
  expect(gpu.inst.path).toBe("gpu");
  const cpu = await draw(module, config, { processor: true });
  const g = measure(gpuPixels(gpu));
  const c = measure(canvasPixels(cpu));
  return { gpu, cpu, diff: imageDiff(gpu.canvas, cpu.canvas), ink: g.lit / c.lit, brightness: g.brightness / c.brightness };
}

describe.each(MODULES)("%s", (_name, module) => {
  test.each(module.presets.map((p) => p.id))("preset %s: drawn on the graphics card, it looks like the processor path's picture", async (presetId) => {
    const { diff, ink, brightness, gpu } = await compare(module, configFor(module, presetId, 1));
    notes.push(`${module.id} ${presetId}: diff ${diff.toFixed(2)}, ink ${ink.toFixed(3)}, brightness ${brightness.toFixed(3)}`);
    // Measured on 2026-12-13 (SwiftShader): differences 0.21 to 1.35, ink 0.993 to 1.003, brightness 0.996 to 1.004.
    expect(diff, `difference ${diff.toFixed(2)}`).toBeLessThanOrEqual(4);
    expect(ink, "lit pixels against the processor path").toBeGreaterThan(0.96);
    expect(ink).toBeLessThan(1.04);
    expect(brightness, "brightness of the lit pixels against the processor path").toBeGreaterThan(0.96);
    expect(brightness).toBeLessThan(1.04);
    expect(gpuPixels(gpu)(0, 0), "a corner is the studio background").toEqual(BG);
  }, 180000);

  test("every point is counted once", async () => {
    const config = configFor(module, null, 1, { points: 100000 });
    const r = await draw(module, config);
    const d = r.inst.__debug.ifs.debug();
    const { counts } = d.readCounts();
    const total = counts.reduce((a, b) => a + b, 0);
    const expected = module.id === "chaos-game" ? 100000 - 21 : 100000; // the processor path's chaos game skips its first 21 points
    expect(d.plotted).toBe(expected);
    expect(total).toBe(expected);
  });

  test("create() hands the graphics card at most one round of points; the rest follows frame by frame", async () => {
    const canvas = makeCanvas(W, H);
    const handle = createModuleContext({ seed: 1, dpr: 1 });
    const inst = module.create(canvas, configFor(module, null, 1, { points: 1000000 }), handle.ctx);
    const r = { inst, canvas, handle };
    live.push(r);
    expect(inst.__debug.ifs.debug().plotted).toBeLessThanOrEqual(MAX_WALKERS);
    expect(inst.isBusy()).toBe(true);
    await settle(r);
    expect(inst.__debug.ifs.debug().plotted).toBe(module.id === "chaos-game" ? 1000000 - 21 : 1000000);
  }, 180000);

  test("the same seed gives the same picture, and another seed different noise", async () => {
    const a = gpuPixels(await draw(module, configFor(module, null, 1)));
    const b = gpuPixels(await draw(module, configFor(module, null, 1)));
    const c = gpuPixels(await draw(module, configFor(module, null, 2)));
    let sameAB = 0;
    let sameAC = 0;
    let n = 0;
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        n++;
        if (a(x, y).join() === b(x, y).join()) sameAB++;
        if (a(x, y).join() === c(x, y).join()) sameAC++;
      }
    }
    expect(sameAB).toBe(n);
    expect(sameAC).toBeLessThan(n);
  });

  test("after the context comes back, the picture is drawn again", async () => {
    const r = await draw(module, configFor(module, null, 1, { points: 50000 }));
    const before = gpuPixels(r);
    await lose(r.canvas, r.inst.__debug.gpu.gl);
    await new Promise((res) => setTimeout(res, 30));
    await restore(r.canvas);
    await settle(r);
    const after = gpuPixels(r);
    for (const [x, y] of [[160, 120], [100, 60], [220, 180], [5, 5]]) expect(after(x, y)).toEqual(before(x, y));
  });
});

test("rounds per frame double while the card keeps up and halve when it falls behind, within 1 and MAX_ROUNDS", () => {
  expect(nextRounds(1, 1)).toBe(2);
  expect(nextRounds(MAX_ROUNDS, 1)).toBe(MAX_ROUNDS);
  expect(nextRounds(8, 2)).toBe(8);
  expect(nextRounds(8, 3)).toBe(4);
  expect(nextRounds(1, 9)).toBe(1);
});

describe("Chaos game: the walkers reach the fractal before they count", () => {
  // At a jump ratio of 0.1, a jump moves a walker only a tenth of the way: it takes dozens of steps to reach the fractal
  // from the start, and points counted on the way would show as a haze.
  test.each([0.1, 0.25, 0.9])("jump ratio %d with 4 corners and the center: no haze", async (ratio) => {
    const config = configFor(chaosGame, null, 1, { corners: 4, includeCenter: true, ratio, points: 300000 });
    const { diff, ink } = await compare(withSweep(chaosGame), config);
    notes.push(`chaos ratio ${ratio}: diff ${diff.toFixed(2)}, ink ${ink.toFixed(3)}`);
    // Measured on 2026-12-13: differences 0 to 2.02, ink 0.994 to 1.000.
    expect(diff, `difference ${diff.toFixed(2)}`).toBeLessThanOrEqual(4);
    expect(ink).toBeGreaterThan(0.96);
    expect(ink).toBeLessThan(1.04);
  }, 180000);
});
