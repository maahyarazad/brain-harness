// The kaleidoscopes and Random with the real shaders (specs/007-kaleidoscope-random quickstart).
import { afterEach, describe, expect, test } from "vitest";
import kaleidoscope from "../../studio/visualizations/kaleidoscope/index.js";
import custom from "../../studio/visualizations/kaleidoscope/custom.js";
import { withQuality } from "../../studio/core/quality.js";
import { createRandomInstance, FADE_MS } from "../../studio/visualizations/random/instance.js";
import { VISUALS } from "../../studio/visualizations/random/visuals.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";
import { createRng } from "../../studio/core/rng.js";
import { configFor, imageDiff, lose, makeCanvas, restore, runGpu, runProcessor } from "./gpuHarness.js";

const customModule = withQuality(custom);
let live = [];
const open = (module, { values = {}, ...options } = {}) => {
  const r = runGpu(module, configFor(module, null, 0, values), options);
  live.push(r);
  expect(r.inst.unsupported).toBeFalsy();
  return r;
};
afterEach(() => {
  for (const { inst, handle } of live) {
    inst.destroy();
    handle?.dispose();
  }
  live = [];
});
/** A copy of what a canvas shows. */
const snap = (canvas) => {
  const c = makeCanvas(canvas.width, canvas.height);
  c.getContext("2d").drawImage(canvas, 0, 0);
  return c;
};
const pixels = (canvas) => snap(canvas).getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
/** How far a picture is from being one flat colour (0–255). */
const contrast = (canvas) => {
  const d = pixels(canvas);
  let lo = 255;
  let hi = 0;
  for (let i = 0; i < d.length; i += 4) {
    lo = Math.min(lo, d[i]);
    hi = Math.max(hi, d[i]);
  }
  return hi - lo;
};
const loud = { timestamp: 0, spectrum: new Array(32).fill(1), bass: 1, mid: 1, treble: 1, power: 1, centroid: 3000, onset: false, voiceActive: true, voiceOnset: false };

describe("the picture", () => {
  test("Kaleidoscope custom opens as exactly the same picture as Kaleidoscope", () => {
    const a = open(kaleidoscope, { steps: 20 });
    const b = open(customModule, { steps: 20 });
    expect(pixels(b.canvas)).toEqual(pixels(a.canvas));
    expect(contrast(a.canvas)).toBeGreaterThan(100);
  });

  test("it is mirrored left to right and top to bottom, apart from the drifting sparks", () => {
    const { canvas } = open(customModule, { values: { sparks: 0 } });
    const d = pixels(canvas);
    const { width: w, height: h } = canvas;
    let sum = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        sum += Math.abs(d[i] - d[(y * w + w - 1 - x) * 4]) + Math.abs(d[i] - d[((h - 1 - y) * w + x) * 4]);
      }
    expect(sum / (w * h * 2)).toBeLessThan(1);
  });

  test("the cycle closes without a jump, and moves in between", () => {
    const { inst, canvas } = open(customModule, { values: { sparks: 0 } });
    const at = (phase) => {
      inst.__debug.setPhase(phase);
      inst.render();
      return snap(canvas);
    };
    expect(imageDiff(at(0.99999), at(0))).toBeLessThan(0.5);
    expect(imageDiff(at(0.1), at(0.6))).toBeGreaterThan(15);
  });

  test("every setting changes the picture", () => {
    const base = snap(open(customModule, { steps: 5 }).canvas);
    const changes = { segments: "8", zoom: 1.6, rotation: 30, spin: 45, speed: 3, detail: 2, warp: 4, sparks: 4, palette: "viridis", saturation: 0, contrast: 1.5 };
    for (const [key, value] of Object.entries(changes)) {
      const { canvas } = open(customModule, { steps: 5, values: { [key]: value } });
      expect(imageDiff(base, canvas, { w: 320, h: 240 }), key).toBeGreaterThan(0.02);
    }
  });

  /** The picture 40 steps into a voice at `level` (after `before` steps at 0.9), and the silent one at the same moment. */
  function speak(module, level, { before = 0, values = {}, only = null } = {}) {
    const quiet = open(module, { values });
    const spoken = open(module, { values });
    let now = 0.9;
    spoken.inst.__debug.controller.takeFrames = () => ({ frames: [{ ...loud, bass: now, mid: now, treble: now, power: now, ...only }], demo: false });
    for (let i = 0; i < before + 40; i++) {
      if (i >= before) now = level;
      quiet.inst.step();
      spoken.inst.step();
    }
    quiet.inst.render();
    spoken.inst.render();
    return { quiet: quiet.canvas, spoken: spoken.canvas };
  }

  test("a voice changes it at least twice as much as the first version did (specs/007 FR-015)", () => {
    // The first version's differences, measured the same way (research.md R3).
    const FIRST = { full: 8.02, middling: 3.83 };
    const full = speak(kaleidoscope, 1);
    const middling = speak(kaleidoscope, 0.6, { before: 60 });
    const now = { full: imageDiff(full.quiet, full.spoken), middling: imageDiff(middling.quiet, middling.spoken) };
    console.log(`[kaleidoscope] voice against silence: full ${now.full.toFixed(2)}, middling ${now.middling.toFixed(2)}`);
    expect(now.full).toBeGreaterThan(2 * FIRST.full);
    expect(now.middling).toBeGreaterThan(2 * FIRST.middling);
  });

  test("each range of sound alone moves it more with the values of All in turn than at the defaults (Story 10)", () => {
    const { bass, mid, treble, sensitivity } = custom.presets.find((p) => p.id === "in-turn").values;
    const silent = { bass: 0, mid: 0, treble: 0 };
    for (const range of Object.keys(silent)) {
      const { [range]: _, ...only } = silent;
      const moved = (values) => {
        const { quiet, spoken } = speak(customModule, 0.6, { before: 60, only, values });
        return imageDiff(quiet, spoken);
      };
      const usual = moved({});
      const now = moved({ bass, mid, treble, sensitivity });
      console.log(`[kaleidoscope] only ${range}: ${usual.toFixed(2)} at the defaults, ${now.toFixed(2)} with All in turn`);
      expect(now, range).toBeGreaterThan(usual);
    }
  });

  test.each([1, 3])("at Sensitivity %i, the strongest voice settings brighten it by three tenths at most", (sensitivity) => {
    const { quiet, spoken } = speak(customModule, 1, { values: { bass: 3, mid: 3, treble: 0, sparks: 0, sensitivity } });
    const mean = (canvas) => pixels(canvas).reduce((s, v, i) => (i % 4 === 3 ? s : s + v), 0);
    const ratio = mean(spoken) / mean(quiet);
    console.log(`[kaleidoscope] brightness at strength 3: x${ratio.toFixed(2)}`);
    expect(ratio).toBeLessThanOrEqual(1.3);
  });

  test("the Loud voice preset still differs clearly from the default strength", () => {
    const usual = speak(customModule, 1);
    const strongest = speak(customModule, 1, { values: { bass: 3, mid: 3, treble: 3 } });
    const diff = imageDiff(usual.spoken, strongest.spoken);
    console.log(`[kaleidoscope] Loud voice against the default: ${diff.toFixed(2)}`);
    expect(diff).toBeGreaterThan(5);
  });

  test("the smaller drawing for slow devices looks the same", () => {
    const { inst, canvas } = open(kaleidoscope, { size: [640, 480] });
    const full = snap(canvas);
    inst.__debug.renderer.setScale(0.6);
    inst.render();
    expect(imageDiff(full, canvas)).toBeLessThan(6);
  });

  test("it comes back after a lost graphics context", async () => {
    const { inst, canvas } = open(kaleidoscope);
    const before = snap(canvas);
    await lose(canvas, inst.__debug.gpu.gl);
    await new Promise((r) => setTimeout(r, 30));
    inst.render(); // harmless while lost
    await restore(canvas); // redraws by itself, also while paused
    expect(imageDiff(before, canvas)).toBeLessThan(0.5);
  });

  test("without a graphics card there is a message, not an error", () => {
    const r = runProcessor(kaleidoscope, configFor(kaleidoscope, null, 0));
    live.push(r);
    expect(r.inst.unsupported).toBe(true);
  });
});

describe("the presets in turn (specs/007 Story 9)", () => {
  test("a picture drawn at half opacity gives the mean of both, and nothing shines through", () => {
    const { inst, canvas } = open(customModule);
    const { renderer } = inst.__debug;
    const drawn = [];
    const render = renderer.render;
    renderer.render = (s) => (drawn.push(s), render(s));
    inst.render();
    const a = drawn[0];
    const b = { ...a, segments: 6, zoom: 1.4 };
    render(a);
    const first = pixels(canvas);
    render(b);
    const second = pixels(canvas);
    render(a);
    render({ ...b, opacity: 0.5 });
    const both = pixels(canvas);
    let worst = 0;
    let apart = 0;
    for (let i = 0; i < both.length; i++) {
      if (i % 4 === 3) {
        expect(both[i]).toBe(255);
        continue;
      }
      worst = Math.max(worst, Math.abs(both[i] - (first[i] + second[i]) / 2));
      apart = Math.max(apart, Math.abs(first[i] - second[i]));
    }
    expect(apart).toBeGreaterThan(100);
    expect(worst).toBeLessThanOrEqual(2);
  });

  test("the first change fades from Original to Snowflake without a jump", () => {
    const { inst, canvas } = open(customModule, { values: { inTurn: true }, steps: 1109 });
    let before = snap(canvas);
    const moved = { usual: 0, change: 0 };
    for (let step = 1110; step <= 1292; step++) {
      inst.step();
      inst.render();
      const now = snap(canvas);
      const part = step < 1200 ? "usual" : "change";
      moved[part] = Math.max(moved[part], imageDiff(before, now));
      before = now;
    }
    console.log(`[kaleidoscope] from frame to frame: usually up to ${moved.usual.toFixed(2)}, in the fade up to ${moved.change.toFixed(2)}`);
    expect(moved.change).toBeLessThan(3 * moved.usual);
    expect(inst.__debug.turns).toMatchObject({ leaving: null, current: { name: "Snowflake" } });
    const original = open(customModule, { steps: 1292 });
    expect(imageDiff(original.canvas, canvas)).toBeGreaterThan(5);
  });
});

test("Random shows and changes the real visualizations, fading, with one graphics context left afterwards", () => {
  let t = 0;
  const canvas = makeCanvas(160, 120);
  const handle = createModuleContext({ seed: 0, dpr: 1 });
  const controller = {
    active: true, session: null,
    takeFrames: () => ({ frames: [loud], demo: false }),
    endFrame() {}, report() {}, reset() {}, action() {}, setPlaying() {}, destroy() {}, onSourceChange: () => () => {},
  };
  const inst = createRandomInstance({ canvas, config: { values: {}, seed: 0 }, ctx: handle.ctx, controller, visuals: VISUALS, rng: createRng(3), now: () => t, minStay: 2000, maxStay: 3000 });
  live.push({ inst, handle });
  const frame = (ms) => {
    t += ms;
    inst.step();
    inst.render();
  };
  frame(0);
  const seen = new Set();
  for (let n = 0; n < 12 && seen.size < 3; n++) {
    for (let i = 0; i < 10; i++) frame(16);
    const showing = inst.__debug.current;
    seen.add(showing.module.id);
    expect(contrast(canvas), showing.module.id).toBeGreaterThan(20);
    while (inst.__debug.current === showing) frame(1000);
    expect(inst.__debug.leaving).toBe(showing);
    for (let ms = 0; ms <= FADE_MS; ms += 1000) frame(1000);
    expect(inst.__debug.leaving).toBeNull();
    // It gave its graphics context back.
    expect(showing.canvas.getContext("webgl2").isContextLost()).toBe(true);
  }
  expect([...seen].sort()).toEqual(["audio-dunes", "audio-fluid", "kaleidoscope"]);
});
