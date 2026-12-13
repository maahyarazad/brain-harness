// The L-system on the graphics card (contracts/fractals-webgl2.md §3): the turtle's segments, worked out on the processor
// as before, drawn as instanced quads with round ends by lsystem/shaders/segment.*.glsl. The processor path is the
// fallback and the oracle.
import { afterAll, afterEach, describe, expect, test } from "vitest";
import lsystem from "../../studio/visualizations/lsystem/index.js";
import { parseRules, expandLSystem, turtleSegments, fitSegments, bucketShade, BUCKETS } from "../../studio/visualizations/lsystem/kernel.js";
import { paletteLut } from "../../studio/core/palettes.js";
import { configFor, withSweep, drawStatic, settle, finish, imageDiff, gpuPixels, lose, restore } from "./gpuHarness.js";

const module = withSweep(lsystem);
const live = [];
afterEach(() => live.splice(0).forEach(finish));
const draw = async (config, options) => {
  const r = await drawStatic(module, config, options);
  live.push(r);
  return r;
};
const BG = [15, 15, 18];
const notes = [];
afterAll(() => console.log(`[lsystem] ${notes.join("; ")}`));
const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

describe.each(module.presets.map((p) => [p.name, p.id]))("%s", (_name, presetId) => {
  test("draws on the graphics card, and looks like the processor path's picture", async () => {
    const config = configFor(module, presetId, 1);
    const gpu = await draw(config);
    expect(gpu.inst.path).toBe("gpu");
    const cpu = await draw(config, { processor: true });
    expect(cpu.inst.path).toBeUndefined();
    const diff = imageDiff(gpu.canvas, cpu.canvas);
    notes.push(`${presetId} ${diff.toFixed(2)}`);
    // Measured on 2026-12-13 (SwiftShader): 0.11 to 1.10.
    expect(diff, `difference ${diff.toFixed(2)}`).toBeLessThanOrEqual(3);
    expect(gpuPixels(gpu)(1, 1), "a margin is the studio background").toEqual(BG);
  }, 120000);
});

describe("the segments and their colors are the processor path's", () => {
  // The Koch curve at depth 2: 16 segments, so each falls in its own color bucket or shares one with few others.
  test("the middle of every segment is drawn, in its color bucket's palette color", async () => {
    const values = { axiom: "F", rules: "F=F+F--F+F", angle: 60, depth: 2, palette: "viridis" };
    const r = await draw(configFor(module, null, 1, values), { size: [400, 300] });
    const at = gpuPixels(r);
    const segs = turtleSegments(expandLSystem("F", parseRules(values.rules).rules, 2).string, 60);
    const n = segs.length / 4;
    expect(n).toBe(16);
    const { s, ox, oy } = fitSegments(segs, 400, 300);
    const lut = paletteLut("viridis");
    const per = Math.ceil(n / BUCKETS);
    for (let i = 0; i < n; i++) {
      const mx = ox + ((segs[i * 4] + segs[i * 4 + 2]) / 2) * s;
      const my = oy + ((segs[i * 4 + 1] + segs[i * 4 + 3]) / 2) * s;
      const k = Math.round(bucketShade(Math.floor(i / per)) * 255) * 3;
      // The line is 2 pixels wide: some pixel next to the middle is fully covered, and has the run's color.
      let found = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (near(at(mx + dx, my + dy), [lut[k], lut[k + 1], lut[k + 2]], 2)) found = true;
      expect(found, `segment ${i}: ${at(mx, my)} near its middle`).toBe(true);
    }
  });

  test("rules with an error draw only the background, as the processor path does", async () => {
    const r = await draw(configFor(module, null, 1, { rules: "F=F+F-F\nnot a rule" }));
    const at = gpuPixels(r);
    for (const [x, y] of [[160, 120], [10, 10], [300, 200]]) expect(at(x, y)).toEqual(BG);
  });

  test("a capped depth is reported as on the processor path, and the segment count too", async () => {
    const notices = [];
    const stats = [];
    await draw(configFor(module, null, 1, { axiom: "F", rules: "F=FF+FF", depth: 12 }), { ctxOptions: { onNotice: (n) => notices.push(n), onStats: (s) => stats.push(s) } });
    expect(notices.some((n) => /Depth capped at \d+/.test(n))).toBe(true);
    expect(stats.at(-1).segments).toMatch(/^[\d,]+$/);
  });
});

describe("after the context comes back", () => {
  test("the picture is drawn again", async () => {
    const r = await draw(configFor(module, "koch", 1));
    const before = gpuPixels(r);
    await lose(r.canvas, r.inst.__debug.gpu.gl);
    await new Promise((res) => setTimeout(res, 30));
    expect(r.inst.isBusy()).toBe(false);
    await restore(r.canvas);
    await settle(r);
    const after = gpuPixels(r);
    let same = 0;
    for (let y = 0; y < 240; y += 6) for (let x = 0; x < 320; x += 6) if (near(before(x, y), after(x, y), 0)) same++;
    expect(same).toBe(Math.ceil(240 / 6) * Math.ceil(320 / 6));
  });
});
