// Leaving, losing the graphics context, and saving pictures, for the five fractals drawn on the graphics card
// (contracts/fractals-webgl2.md §4), as lifecycle.ports.gpu.test.js and capture.ports.gpu.test.js do for the
// animated ports. Each fractal's own file covers a restore; here the cases that are the same for all five.
import { afterEach, describe, expect, test } from "vitest";
import mandelbrot from "../../studio/visualizations/mandelbrot/index.js";
import julia from "../../studio/visualizations/julia/index.js";
import lsystem from "../../studio/visualizations/lsystem/index.js";
import chaosGame from "../../studio/visualizations/chaosGame/index.js";
import barnsley from "../../studio/visualizations/barnsley/index.js";
import { configFor, drawStatic, finish, lose, makeCanvas, withSweep } from "./gpuHarness.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";
import { makeThumbnail } from "../../studio/core/exportFile.js";
import { renderThumbnail } from "../../studio/core/thumbnail.js";

const FRACTALS = [
  ["Mandelbrot set", mandelbrot],
  ["Julia set", julia],
  ["L-system", lsystem],
  ["Chaos game", chaosGame],
  ["Barnsley fern", barnsley],
].map(([name, mod]) => [name, withSweep(mod)]);

const live = [];
afterEach(() => live.splice(0).forEach(finish));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const draw = async (module, options) => {
  const r = await drawStatic(module, configFor(module, null, 1), options);
  live.push(r);
  return r;
};

/** The share of pixels that are not the dark background: a blank picture scores 0. */
async function ink(source, floor = 40) {
  const bmp = await createImageBitmap(source);
  const c = makeCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d");
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let lit = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > floor) lit++;
  return lit / (d.length / 4);
}

// The L-system's lines and the chaos game's dots light few pixels: "clearly more than a blank canvas".
const MIN_INK = 0.003;

describe.each(FRACTALS)("%s", (_name, module) => {
  test("after 30 times opening and leaving, a fresh context still draws the picture", async () => {
    for (let i = 0; i < 30; i++) {
      const canvas = makeCanvas(320, 240);
      const handle = createModuleContext({ seed: 1, dpr: 1 });
      const inst = module.create(canvas, configFor(module, null, 1), handle.ctx);
      expect(inst.path, `open #${i + 1}`).toBe("gpu");
      finish({ inst, handle });
    }
    const r = await draw(module);
    expect(r.inst.path).toBe("gpu");
    expect(await ink(r.canvas)).toBeGreaterThan(MIN_INK);
  }, 120000);

  test("Download image (toBlob) and the saved picture (makeThumbnail) are not blank, after a wait", async () => {
    const { canvas } = await draw(module);
    await wait(50);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    expect(await ink(blob)).toBeGreaterThan(MIN_INK);
    const url = makeThumbnail(canvas);
    expect(url).toMatch(/^data:image\/jpeg/);
    expect(await ink(await (await fetch(url)).blob())).toBeGreaterThan(MIN_INK / 2);
  }, 120000);

  test("the catalog picture (renderThumbnail) is not blank", async () => {
    const out = await renderThumbnail(module);
    expect(out.width).toBe(320);
    expect(await ink(out)).toBeGreaterThan(MIN_INK);
  }, 180000);
});

describe("a context lost for good", () => {
  test("every fractal asks for a restart on the processor path once the context has not come back in time", async () => {
    const asked = new Map();
    const runs = [];
    for (const [name, module] of FRACTALS) {
      const r = await draw(module, { ctxOptions: { onRestart: (o) => asked.set(name, o) } });
      runs.push([name, r]);
    }
    await Promise.all(runs.map(([, r]) => lose(r.canvas, r.inst.__debug.gpu.gl)));
    await wait(800);
    expect(asked.size, "nothing asked for after 0.8 s").toBe(0);
    for (const [name, r] of runs) expect(r.inst.isBusy(), `${name} is not busy while lost`).toBe(false);
    await wait(3000);
    for (const [name] of runs) expect(asked.get(name), `${name} asked for a restart on the processor path`).toMatchObject({ forceProcessor: true });
  }, 60000);
});
