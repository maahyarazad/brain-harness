// The kaleidoscope without a graphics card (specs/007-kaleidoscope-random): the looks, the voice mapping, the knobs and
// the instance over a fake renderer.
import { afterEach, describe, expect, test, vi } from "vitest";
import { LOOKS, LOOK_FIELDS, lookAt, CYCLE_S } from "../../../studio/visualizations/kaleidoscope/looks.js";
import { createKaleidoscopeMapping, MAX_VOICE, voiceGateFor } from "../../../studio/visualizations/kaleidoscope/mapping.js";
import { createKaleidoscopeInstance, DEFAULTS } from "../../../studio/visualizations/kaleidoscope/instance.js";
import kaleidoscope from "../../../studio/visualizations/kaleidoscope/index.js";
import custom from "../../../studio/visualizations/kaleidoscope/custom.js";
import { turnsOf } from "../../../studio/visualizations/kaleidoscope/turns.js";
import { applyPreset, defaultsOf, validateConfig } from "../../../studio/core/knobs.js";
import { withQuality } from "../../../studio/core/quality.js";
import { paletteLut } from "../../../studio/core/palettes.js";
import { VOICE_GATE_DB } from "../../../studio/audio/features.js";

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

describe("Sensitivity (specs/007 Story 10)", () => {
  const level = (l) => voice({ bass: l, mid: l, treble: l, power: l });
  const inTurn = applyPreset(custom, "in-turn").values;
  /** Settled at `l`, after a second at 0.9. */
  const settle = (l, settings, before = 60) => {
    const m = createKaleidoscopeMapping();
    for (let i = 0; i < before; i++) m.step([level(0.9)], settings);
    let out;
    for (let i = 0; i < 60; i++) out = m.step([level(l)], settings);
    return out;
  };
  const KEYS = ["swell", "shift", "sparkle"];

  test("1 is exactly what it was without the setting", () => {
    const a = createKaleidoscopeMapping();
    const b = createKaleidoscopeMapping();
    for (let i = 0; i < 200; i++) {
      const frames = i % 3 ? [level(0.2 + 0.7 * Math.abs(Math.sin(i / 20)))] : [];
      expect(b.step(frames, { bass: 1, mid: 2, treble: 3, sensitivity: 1 })).toEqual(a.step(frames, { bass: 1, mid: 2, treble: 3 }));
    }
  });

  test("the preset answers middling and low levels far more than the defaults, and louder is always more", () => {
    let before = { swell: 0, shift: 0, sparkle: 0 };
    for (const l of [0.5, 0.6, 0.7, 0.8, 0.9]) {
      const now = settle(l, inTurn);
      const usual = settle(l, DEFAULTS);
      for (const key of KEYS) {
        expect(now[key], `${key} at ${l}`).toBeGreaterThan(before[key] * 1.02);
        if (l === 0.5) expect(now[key] / usual[key], key).toBeGreaterThan(2.3);
        if (l === 0.6) expect(now[key] / usual[key], key).toBeGreaterThan(1.9);
      }
      before = now;
    }
    // The shader's limits (kaleidoscope.frag.glsl) are only just reached.
    expect(before.swell).toBeLessThanOrEqual((0.75 / 0.42) * 1.02);
    expect(before.shift).toBeLessThanOrEqual((0.3 / 0.18) * 1.03);
    expect(before.sparkle).toBeLessThanOrEqual((0.8 / 0.5) * 1.02);
  });

  test("a soft voice at −50 dBFS moves it clearly", () => {
    const out = settle(1 / 6, inTurn, 0);
    for (const key of KEYS) expect(out[key], key).toBeGreaterThan(1);
  });

  test("a range without any sound, and sound that is not voice, stay at exactly 0", () => {
    const m = createKaleidoscopeMapping();
    let out;
    for (let i = 0; i < 60; i++) out = m.step([{ ...level(0.5), treble: 0 }], { ...inTurn, sensitivity: 3 });
    expect(out.sparkle).toBe(0);
    expect(out.swell).toBeGreaterThan(1);
    const noise = createKaleidoscopeMapping();
    for (let i = 0; i < 60; i++) out = noise.step([{ ...level(0.9), voiceActive: false }], { ...inTurn, sensitivity: 3 });
    expect(out).toEqual({ swell: 0, shift: 0, sparkle: 0 });
  });

  test("the voice detector's gate falls from −45 to −55 dBFS, and no further", () => {
    expect([1, 1.5, 2, 3].map(voiceGateFor)).toEqual([VOICE_GATE_DB, -50, -55, -55]);
  });
});

test("Kaleidoscope has no settings; Kaleidoscope custom starts at the same values", () => {
  expect(kaleidoscope.knobs).toEqual([]);
  expect(kaleidoscope.presets).toEqual([]);
  const { quality, ...values } = defaultsOf(withQuality(custom)).values;
  expect(quality).toBe("auto");
  expect(values).toEqual(DEFAULTS);
});

function setup(values = {}, options = {}) {
  const renderer = { render: vi.fn(), resize: vi.fn(), setScale: vi.fn() };
  const queue = [];
  const controller = { takeFrames: vi.fn(() => ({ frames: queue.splice(0) })), endFrame: vi.fn(), report: vi.fn(), reset: vi.fn(), action: vi.fn(), setPlaying: vi.fn(), destroy: vi.fn(), onSourceChange: vi.fn(() => vi.fn()), setVoiceGate: vi.fn(), ...options.controller };
  const gpu = { dispose: vi.fn() };
  const ctx = { palette: paletteLut, reportStats: vi.fn() };
  const inst = createKaleidoscopeInstance({ config: { values, seed: 0 }, ctx, renderer, gpu, ...options, controller });
  return { inst, ctx, renderer, controller, gpu, queue, drawn: () => renderer.render.mock.lastCall[0] };
}

describe("the instance", () => {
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

  test("Sensitivity sets the gate of the voice detector, and does without one that cannot be set (Random's)", () => {
    const { inst, controller } = setup();
    expect(controller.setVoiceGate).toHaveBeenLastCalledWith(-45);
    inst.update({ values: { ...DEFAULTS, sensitivity: 2 }, seed: 0 }, ["sensitivity"]);
    expect(controller.setVoiceGate).toHaveBeenLastCalledWith(-55);
    inst.update({ values: { ...DEFAULTS, sensitivity: 3 }, seed: 0 }, ["sensitivity"]);
    expect(controller.setVoiceGate).toHaveBeenLastCalledWith(-55);
    const shared = setup({ sensitivity: 2 }, { controller: { setVoiceGate: undefined } });
    expect(() => shared.inst.update({ values: { ...DEFAULTS }, seed: 0 }, ["sensitivity"])).not.toThrow();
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

describe("the presets in turn", () => {
  const turns = turnsOf(custom.presets, DEFAULTS);
  const inTurn = (values = {}, options = {}) => setup({ ...DEFAULTS, inTurn: true, ...values }, { turns, ...options });
  const run = (inst, steps) => {
    for (let i = 0; i < steps; i++) inst.step();
  };
  /** The render() calls of one frame. */
  const frame = ({ inst, renderer }) => {
    renderer.render.mockClear();
    inst.render();
    return renderer.render.mock.calls.map(([s]) => s);
  };

  test("the preset switches them on, and an old link leaves them off", () => {
    expect(applyPreset(custom, "in-turn").values.inTurn).toBe(true);
    for (const p of custom.presets) if (p.id !== "in-turn") expect(applyPreset(custom, p.id).values.inTurn, p.id).toBe(false);
    const old = validateConfig(custom, { values: { segments: "6", zoom: 1.1 } });
    expect(old.replaced).toEqual([]);
    expect(old.config.values).toMatchObject({ segments: "6", zoom: 1.1, inTurn: false });
  });

  test("each turn shows exactly what its preset gives, with the visitor's voice settings", () => {
    const s = inTurn({ bass: 0, mid: 2 });
    run(s.inst, 600);
    for (const { name, look } of turns) {
      const calls = frame(s);
      expect(calls, name).toHaveLength(1);
      const { zoom, detail, warp, sparks, saturation, contrast } = look;
      expect(calls[0], name).toMatchObject({ zoom, detail, warp, sparks, saturation, contrast, segments: Number(look.segments), lut: paletteLut(look.palette) });
      expect(calls[0].opacity ?? 1).toBe(1);
      s.queue.push(voice());
      s.inst.step();
      const [swell, shift] = frame(s)[0].voice;
      expect(swell).toBe(0);
      expect(shift).toBeGreaterThan(0);
      run(s.inst, 1199);
    }
  });

  test("a fade draws the leaving look and the new one over it, with one sample each", () => {
    const s = inTurn();
    s.inst.setQuality("high");
    run(s.inst, 1100);
    expect(frame(s)).toMatchObject([{ samples: 4 }]);
    run(s.inst, 145);
    const [leaving, coming, ...rest] = frame(s);
    expect(rest).toEqual([]);
    expect(leaving).toMatchObject({ segments: 4, samples: 1 });
    expect(leaving.opacity ?? 1).toBe(1);
    expect(coming).toMatchObject({ segments: 6, samples: 1, opacity: s.inst.__debug.turns.mix });
    expect(coming.opacity).toBeGreaterThan(0.2);
    expect(coming.opacity).toBeLessThan(0.8);
    expect(coming.phase).toBe(leaving.phase);
  });

  test("a look that spins starts straight, and keeps turning while it leaves", () => {
    const s = inTurn();
    run(s.inst, 1200);
    expect(frame(s)[1].angle).toBeCloseTo(0, 2); // Snowflake
    run(s.inst, 1200);
    const [snowflake, mandala] = frame(s);
    expect(snowflake.angle).toBeCloseTo((4 * 20 * Math.PI) / 180, 1);
    expect(mandala.angle).toBeCloseTo(0, 2);
    run(s.inst, 30);
    const later = frame(s);
    expect(later[0].angle).toBeGreaterThan(snowflake.angle);
    expect(later[1].angle).toBeLessThan(0);
  });

  test("the cycle goes on without a jump, at the speed of each look", () => {
    const s = inTurn();
    let before = s.inst.__debug.state.phase;
    for (let i = 0; i < 6000; i++) {
      s.inst.step();
      const { phase } = s.inst.__debug.state;
      expect((phase - before + 1) % 1).toBeLessThan(1.01 / (CYCLE_S * 60));
      before = phase;
    }
  });

  test("on a slow device (quality Low) the change is a cut", () => {
    const s = inTurn();
    s.inst.setQuality("low");
    run(s.inst, 1210);
    expect(frame(s)).toMatchObject([{ segments: 6 }]);
    const fixed = inTurn({ quality: "low" }); // chosen before it opened
    run(fixed.inst, 1210);
    expect(frame(fixed)).toMatchObject([{ segments: 6 }]);
  });

  test("the name of the look showing is reported once per change", () => {
    const s = inTurn();
    expect(s.ctx.reportStats.mock.calls).toEqual([[{ nowShowing: "Original" }]]);
    for (let i = 0; i < 2500; i++) {
      s.inst.step();
      s.inst.render();
    }
    expect(s.ctx.reportStats.mock.calls.map(([v]) => v.nowShowing)).toEqual(["Original", "Snowflake", "Mandala"]);
  });

  test("switched off, the visitor's own settings are back at once; switched on, it starts with the first look", () => {
    const s = inTurn({ zoom: 2, palette: "fire" });
    run(s.inst, 1300);
    s.inst.update({ values: { ...DEFAULTS, inTurn: false, zoom: 2, palette: "fire" }, seed: 0 }, ["inTurn"]);
    expect(s.drawn()).toMatchObject({ zoom: 2, segments: 4, lut: paletteLut("fire") });
    expect(s.ctx.reportStats).toHaveBeenLastCalledWith(null);
    s.inst.update({ values: { ...DEFAULTS, inTurn: true, zoom: 2, palette: "fire" }, seed: 0 }, ["inTurn"]);
    expect(s.drawn()).toMatchObject({ zoom: 1, segments: 4, lut: paletteLut("ember") });
    expect(s.ctx.reportStats).toHaveBeenLastCalledWith({ nowShowing: "Original" });
    run(s.inst, 1199);
    expect(frame(s)).toHaveLength(1);
  });

  test("another setting does not start them over, Reset does", () => {
    const s = inTurn();
    run(s.inst, 1300);
    s.inst.update({ values: { ...DEFAULTS, inTurn: true, bass: 3 }, seed: 0 }, ["bass"]);
    expect(s.drawn().segments).toBe(6);
    s.inst.reset();
    s.inst.render();
    expect(s.drawn().segments).toBe(4);
    expect(s.ctx.reportStats).toHaveBeenLastCalledWith({ nowShowing: "Original" });
  });

  test("a whole round leaves the microphone alone", () => {
    const s = inTurn();
    run(s.inst, 6100);
    for (const name of ["destroy", "reset", "action", "setPlaying"]) expect(s.controller[name], name).not.toHaveBeenCalled();
  });

  test("without them, nothing is different", () => {
    const a = setup({ spin: 10, palette: "fire" });
    const b = setup({ spin: 10, palette: "fire" }, { turns });
    for (let i = 0; i < 300; i++) {
      for (const s of [a, b]) {
        if (i > 100) s.queue.push(voice());
        s.inst.step();
        s.inst.render();
      }
    }
    expect(b.renderer.render.mock.calls).toEqual(a.renderer.render.mock.calls);
    expect(b.ctx.reportStats).not.toHaveBeenCalled();
  });

  test("only the settings that still act are offered", () => {
    const shown = (values) => custom.knobs.filter((k) => !k.when || k.when({ ...DEFAULTS, ...values })).map((k) => k.key);
    expect(shown({})).toEqual(Object.keys(defaultsOf(custom).values));
    expect(shown({ inTurn: true })).toEqual(custom.knobs.filter((k) => k.key === "inTurn" || k.group === "Voice").map((k) => k.key));
  });
});

afterEach(() => vi.restoreAllMocks());
