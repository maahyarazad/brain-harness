// The Mandelbrot and Julia sets on the graphics card (contracts/fractals-webgl2.md §1): perturbation against a
// double-precision reference orbit in shaders/escape.frag.glsl, passes in bands, and the last picture mapped onto
// the current view by shaders/present.frag.glsl. The processor path (escapeCpu.js) is the reference picture.
import { afterAll, afterEach, describe, expect, test } from "vitest";
import mandelbrot from "../../studio/visualizations/mandelbrot/index.js";
import julia from "../../studio/visualizations/julia/index.js";
import { configFor, drawStatic, settle, finish, imageDiff, gpuPixels, canvasPixels, lose, restore, makeCanvas } from "./gpuHarness.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";

const live = [];
afterEach(() => live.splice(0).forEach(finish));
const notes = [];
afterAll(() => console.log(`[escape] ${notes.join("; ")}`));
const W = 320;
const H = 240;
const BG = [15, 15, 18];

const draw = async (module, config, options) => {
  const r = await drawStatic(module, config, options);
  live.push(r);
  return r;
};
const withView = (module, view, values = {}) => ({ ...configFor(module, null, 1, values), view });

/** The share of pixels that are the background (points that never escape). */
function insideShare(at) {
  let n = 0;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (at(x, y).join() === BG.join()) n++;
  return n / ((W / 2) * (H / 2));
}

async function compare(label, module, config, limit) {
  const gpu = await draw(module, config);
  expect(gpu.inst.path).toBe("gpu");
  const cpu = await draw(module, config, { processor: true });
  const diff = imageDiff(gpu.canvas, cpu.canvas);
  const inside = [insideShare(gpuPixels(gpu)), insideShare(canvasPixels(cpu))];
  notes.push(`${label}: diff ${diff.toFixed(2)}, inside ${inside.map((v) => v.toFixed(3)).join(" vs ")}`);
  expect(diff, `difference ${diff.toFixed(2)}`).toBeLessThanOrEqual(limit);
  expect(Math.abs(inside[0] - inside[1]), "share of points that never escape").toBeLessThan(0.01);
  return { gpu, cpu };
}

const SEAHORSE = { cx: -0.743643887037158704752, cy: 0.131825904205311970493 };

// Measured on 2026-12-13 (SwiftShader): differences 0.00 to 0.43 at the default views and presets, 0.06 to 1.42 in
// the deep zooms, and the same share of points that never escape in every picture.
describe("the picture against the processor path's", () => {
  test("Mandelbrot at the default view", () => compare("mandelbrot default", mandelbrot, configFor(mandelbrot, null, 1), 1), 120000);
  test("Mandelbrot with plain counts (smooth coloring off)", () => compare("mandelbrot plain", mandelbrot, configFor(mandelbrot, null, 1, { smooth: false }), 1), 120000);
  test("Mandelbrot in Seahorse Valley at 10⁴", () => compare("seahorse 1e4", mandelbrot, withView(mandelbrot, { ...SEAHORSE, zoom: 1e4 }, { iterations: 600 }), 3), 120000);
  test("Mandelbrot in Seahorse Valley at 10⁸, past what 32-bit floats resolve", () => compare("seahorse 1e8", mandelbrot, withView(mandelbrot, { ...SEAHORSE, zoom: 1e8 }, { iterations: 2000 }), 3), 180000);
  test("Mandelbrot in Seahorse Valley at 10¹²", () => compare("seahorse 1e12", mandelbrot, withView(mandelbrot, { ...SEAHORSE, zoom: 1e12 }, { iterations: 5000 }), 3), 240000);
  test.each(julia.presets.map((p) => p.id))("Julia preset %s", (id) => compare(`julia ${id}`, julia, configFor(julia, id, 1), 1), 120000);
  test("Julia, the spiral at 10⁶", () => compare("julia spiral 1e6", julia, withView(julia, { cx: -0.5275031186435346, cy: 0.07591217835228786, zoom: 1e6 }, { iterations: 1500 }), 3), 180000);
});

describe("drawing in passes", () => {
  test("isBusy until the sharp picture is on screen; after a zoom it settles on the same picture as a fresh instance", async () => {
    const config = configFor(mandelbrot, null, 1);
    const canvas = makeCanvas(W, H);
    const views = [];
    const handle = createModuleContext({ seed: 1, dpr: 1, onView: (v) => views.push(v) });
    const inst = mandelbrot.create(canvas, config, handle.ctx);
    const r = { inst, canvas, handle };
    live.push(r);
    expect(inst.path).toBe("gpu");
    expect(inst.isBusy()).toBe(true);
    await settle(r);
    expect(inst.isBusy()).toBe(false);
    inst.pointer({ type: "pinch", x: 100, y: 80, scale: 2 });
    expect(inst.isBusy()).toBe(true);
    await settle(r);
    const view = views.at(-1);
    expect(view.zoom).toBeCloseTo(2, 12);
    const fresh = await draw(mandelbrot, { ...config, view });
    const a = gpuPixels(r);
    const b = gpuPixels(fresh);
    for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) expect(a(x, y), `(${x}, ${y})`).toEqual(b(x, y));
  }, 120000);

  test("a drag moves the last picture with the pointer at once, pixel for pixel", async () => {
    const r = await draw(mandelbrot, configFor(mandelbrot, null, 1));
    const before = gpuPixels(r);
    r.inst.pointer({ type: "down", x: 100, y: 100, button: 0 });
    r.inst.pointer({ type: "move", x: 130, y: 110, button: 0 });
    const after = gpuPixels(r);
    for (let y = 10; y < H; y += 3) for (let x = 30; x < W; x += 3) expect(after(x, y), `(${x}, ${y})`).toEqual(before(x - 30, y - 10));
    expect(after(5, 5)).toEqual(BG); // uncovered: the background, until the new preview arrives
    r.inst.pointer({ type: "up", x: 130, y: 110, button: 0 });
  }, 120000);

  test("a pinch scales the last picture about the fingers at once, as the processor path's drawImage does", async () => {
    const r = await draw(mandelbrot, configFor(mandelbrot, null, 1));
    const { width: w, height: h } = r.canvas;
    const old = r.inst.__debug.gpu.readback({ w, h, fbo: null }, new Uint8Array(w * h * 4));
    r.inst.pointer({ type: "pinch", x: 100, y: 80, scale: 2 });
    const now = gpuPixels(r);
    // Canvas pixel (X, Y) shows the old picture at (X + 0.5)/2 + 50, (Y + 0.5)/2 + 40, bilinear.
    const oldAt = (x, y) => {
      const i = ((h - 1 - y) * w + x) * 4;
      return [old[i], old[i + 1], old[i + 2]];
    };
    let worst = 0;
    for (let Y = 4; Y < h - 4; Y += 5) {
      for (let X = 4; X < w - 4; X += 5) {
        const u = (X + 0.5) / 2 + 50 - 0.5;
        const v = (Y + 0.5) / 2 + 40 - 0.5;
        const [x0, y0] = [Math.floor(u), Math.floor(v)];
        const [fx, fy] = [u - x0, v - y0];
        const mix = (a, b, t) => a.map((c, k) => c + (b[k] - c) * t);
        const want = mix(mix(oldAt(x0, y0), oldAt(x0 + 1, y0), fx), mix(oldAt(x0, y0 + 1), oldAt(x0 + 1, y0 + 1), fx), fy);
        const got = now(X, Y);
        worst = Math.max(worst, ...got.map((c, k) => Math.abs(c - want[k])));
      }
    }
    expect(worst).toBeLessThanOrEqual(2);
  }, 120000);

  test("a pass is split into bands, each fenced before the next, so no draw keeps the graphics card for long", async () => {
    const config = withView(mandelbrot, { cx: -0.75, cy: 0.1, zoom: 50 }, { iterations: 5000 });
    const r = await draw(mandelbrot, config, { size: [640, 480] });
    const stats = r.inst.__debug.stats();
    // Full pass: 640 × 480 samples × 5000 iterations at most = 1.5·10⁹, and a band may hold at most 2^28.
    expect(stats.bands).toBeGreaterThanOrEqual(6);
    expect(stats.largestBand).toBeLessThanOrEqual(2 ** 28);
  }, 240000);

  test("after the context comes back, the same picture is drawn again", async () => {
    const r = await draw(julia, configFor(julia, "rabbit", 1));
    const before = gpuPixels(r);
    await lose(r.canvas, r.inst.__debug.gpu.gl);
    await new Promise((res) => setTimeout(res, 30));
    expect(r.inst.isBusy()).toBe(false);
    await restore(r.canvas);
    await settle(r);
    const after = gpuPixels(r);
    for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) expect(after(x, y), `(${x}, ${y})`).toEqual(before(x, y));
  }, 120000);

  test("changing a setting draws the new picture; the old one stays until then", async () => {
    const r = await draw(julia, configFor(julia, null, 1));
    const before = gpuPixels(r);
    r.inst.update(configFor(julia, "dendrite", 1), ["cRe", "cIm"]);
    expect(gpuPixels(r)(160, 120)).toEqual(before(160, 120));
    await settle(r);
    const fresh = await draw(julia, configFor(julia, "dendrite", 1));
    const a = gpuPixels(r);
    const b = gpuPixels(fresh);
    for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) expect(a(x, y)).toEqual(b(x, y));
  }, 120000);
});
