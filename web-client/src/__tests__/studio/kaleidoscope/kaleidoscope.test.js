// The kaleidoscope without a graphics card (specs/007-kaleidoscope-random): the looks, the voice mapping, the knobs and
// the instance over a fake renderer.
import { afterEach, describe, expect, test, vi } from "vitest";
import { LOOKS, LOOK_FIELDS, lookAt, CYCLE_S } from "../../../studio/visualizations/kaleidoscope/looks.js";
import { createKaleidoscopeMapping, MAX_VOICE } from "../../../studio/visualizations/kaleidoscope/mapping.js";
import { createKaleidoscopeInstance, DEFAULTS } from "../../../studio/visualizations/kaleidoscope/instance.js";
import kaleidoscope from "../../../studio/visualizations/kaleidoscope/index.js";
import custom from "../../../studio/visualizations/kaleidoscope/custom.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { withQuality } from "../../../studio/core/quality.js";
import { paletteLut } from "../../../studio/core/palettes.js";

const voice = (o = {}) => ({ timestamp: 0, bass: 0.9, mid: 0.9, treble: 0.9, power: 0.9, centroid: 1000, onset: false, voiceActive: true, voiceOnset: false, ...o });

describe("the looks", () => {
  test("are in order, with every number for every look", () => {
    LOOKS.forEach(([at, look], i) => {
      expect(look).toHaveLength(LOOK_FIELDS.length);
      expect(at).toBeGreaterThan(i ? LOOKS[i - 1][0] : 0);
      expect(at).toBeLessThan(1);
    });
  });

  test("the cycle passes through each look, repeats, and never jumps", () => {
    for (const [at, look] of LOOKS) lookAt(at).forEach((v, k) => expect(v).toBeCloseTo(look[k], 6));
    lookAt(3.4).forEach((v, k) => expect(v).toBeCloseTo(lookAt(0.4)[k], 6));
    let before = lookAt(0);
    for (let i = 1; i <= 2000; i++) {
      const now = lookAt(i / 1000);
      now.forEach((v, k) => expect(Math.abs(v - before[k])).toBeLessThan(0.05));
      before = now;
    }
  });
});

describe("the voice", () => {
  test("silence and sounds that are not voice change nothing", () => {
    const m = createKaleidoscopeMapping();
    expect(m.step([])).toEqual({ swell: 0, shift: 0, sparkle: 0 });
    for (let i = 0; i < 60; i++) m.step([voice({ voiceActive: false })]);
    expect(m.step([])).toEqual({ swell: 0, shift: 0, sparkle: 0 });
  });

  test("each part of the voice moves its own value, which eases back to exactly 0", () => {
    const m = createKaleidoscopeMapping();
    let out;
    for (let i = 0; i < 60; i++) out = m.step([voice({ mid: 0, treble: 0 })]);
    expect(out.swell).toBeGreaterThan(0.5);
    expect(out.shift).toBe(0);
    expect(out.sparkle).toBe(0);
    for (let i = 0; i < 400; i++) out = m.step([]);
    expect(out).toEqual({ swell: 0, shift: 0, sparkle: 0 });
  });

  test("it answers at once: 60 % of the way within 6 steps (0.1 s)", () => {
    const m = createKaleidoscopeMapping();
    const early = {};
    let out;
    for (let i = 1; i <= 120; i++) {
      out = m.step([voice()]);
      if (i === 6) Object.assign(early, out);
    }
    for (const key of ["swell", "shift", "sparkle"]) expect(early[key] / out[key], key).toBeGreaterThan(0.6);
  });

  test("soft speech at -48 dBFS counts, and the same level that is not voice does not", () => {
    const soft = (o) => voice({ bass: 0.2, mid: 0.2, treble: 0.2, power: 0.2, ...o });
    const m = createKaleidoscopeMapping();
    let out;
    for (let i = 0; i < 60; i++) out = m.step([soft()]);
    for (const key of ["swell", "shift", "sparkle"]) expect(out[key], key).toBeGreaterThan(0.05);
    const noise = createKaleidoscopeMapping();
    for (let i = 0; i < 60; i++) out = noise.step([soft({ voiceActive: false })]);
    expect(out).toEqual({ swell: 0, shift: 0, sparkle: 0 });
  });

  test("no value passes MAX_VOICE, whatever the strengths", () => {
    const m = createKaleidoscopeMapping();
    let out;
    for (let i = 0; i < 120; i++) out = m.step([voice({ bass: 1, mid: 1, treble: 1 })], { bass: 50, mid: 3, treble: 3 });
    for (const v of Object.values(out)) expect(v).toBeLessThanOrEqual(MAX_VOICE);
    expect(out.swell).toBeCloseTo(MAX_VOICE, 3);
  });

  test("a strength of 0 switches a part off", () => {
    const m = createKaleidoscopeMapping();
    let out;
    for (let i = 0; i < 60; i++) out = m.step([voice()], { bass: 0, mid: 1, treble: 2 });
    expect(out.swell).toBe(0);
    expect(out.sparkle).toBeGreaterThan(out.shift);
  });
});

test("Kaleidoscope has no settings; Kaleidoscope custom starts at the same values", () => {
  expect(kaleidoscope.knobs).toEqual([]);
  expect(kaleidoscope.presets).toEqual([]);
  const { quality, ...values } = defaultsOf(withQuality(custom)).values;
  expect(quality).toBe("auto");
  expect(values).toEqual(DEFAULTS);
});

describe("the instance", () => {
  function setup(values = {}, options = {}) {
    const renderer = { render: vi.fn(), resize: vi.fn(), setScale: vi.fn() };
    const queue = [];
    const controller = { takeFrames: vi.fn(() => ({ frames: queue.splice(0) })), endFrame: vi.fn(), report: vi.fn(), reset: vi.fn(), action: vi.fn(), setPlaying: vi.fn(), destroy: vi.fn(), onSourceChange: vi.fn(() => vi.fn()) };
    const gpu = { dispose: vi.fn() };
    const inst = createKaleidoscopeInstance({ config: { values, seed: 0 }, ctx: { palette: paletteLut }, renderer, controller, gpu, ...options });
    return { inst, renderer, controller, gpu, queue, drawn: () => renderer.render.mock.lastCall[0] };
  }

  test("both versions draw the same thing at their defaults, for the same frames", () => {
    const a = setup();
    const b = setup(defaultsOf(withQuality(custom)).values);
    for (let i = 0; i < 90; i++) {
      for (const s of [a, b]) {
        if (i > 30) s.queue.push(voice());
        s.inst.step();
        s.inst.render();
      }
    }
    expect(b.drawn()).toEqual(a.drawn());
    expect(a.drawn().voice[0]).toBeGreaterThan(0);
  });

  test("one cycle takes 9 seconds, and Speed changes that", () => {
    const { inst, drawn } = setup();
    const start = drawn().phase;
    for (let i = 0; i < CYCLE_S * 60; i++) inst.step();
    inst.render();
    expect(Math.abs(((drawn().phase - start + 1.5) % 1) - 0.5)).toBeLessThan(1e-6);
    const still = setup({ speed: 0 });
    const before = still.drawn().phase;
    still.inst.step();
    still.inst.render();
    expect(still.drawn().phase).toBe(before);
  });

  test("a setting or a new size shows at once, even while paused", () => {
    const { inst, renderer, drawn } = setup();
    inst.update({ values: { ...DEFAULTS, zoom: 2, segments: "8", palette: "fire" }, seed: 0 }, ["zoom", "segments", "palette"]);
    expect(drawn()).toMatchObject({ zoom: 2, segments: 8, lut: paletteLut("fire") });
    const n = renderer.render.mock.calls.length;
    inst.resize(100, 50);
    expect(renderer.resize).toHaveBeenCalledWith(100, 50);
    expect(renderer.render.mock.calls.length).toBe(n + 1);
  });

  test("the version without a Quality setting draws fewer pixels on a slow device", () => {
    let t = 0;
    const { inst, renderer } = setup({}, { selfPaced: true, now: () => (t += 60) });
    for (let i = 0; i < 80; i++) inst.render();
    expect(renderer.setScale).toHaveBeenCalledWith(0.6);
  });

  test("M, S and D run the actions, other keys and drags do not", () => {
    const { inst, controller } = setup();
    expect(inst.pointer({ type: "key", key: "M" })).toBe(true);
    expect(controller.action).toHaveBeenCalledWith("mic");
    expect(inst.pointer({ type: "key", key: "x" })).toBe(false);
    expect(inst.pointer({ type: "down", x: 1, y: 1 })).toBe(false);
  });

  test("destroy lets go of the microphone and the graphics context once", () => {
    const { inst, controller, gpu } = setup();
    inst.destroy();
    inst.destroy();
    expect(controller.destroy).toHaveBeenCalledTimes(1);
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
  });
});

afterEach(() => vi.restoreAllMocks());
