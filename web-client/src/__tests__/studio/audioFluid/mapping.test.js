// specs/006-sync-audio-visual/contracts/audio-fluid-module.md §5 (task T041)
import { describe, expect, test } from "vitest";
import { createMapping, centroidPosition, MAX_SPLATS, SURGE, ORBIT, DEFAULT_NOISE_GATE_DB } from "../../../studio/visualizations/audioFluid/mapping.js";
import { createRng } from "../../../studio/core/rng.js";

const VALUES = { bassPush: 1, midSwirl: 1, trebleSparkle: 1, sensitivity: "medium", smoothing: 0.5, colorFrom: "brightness" };
const colorAt = (t) => [t, t, t];
const strokeColor = (n) => [n, n, n];
const opts = (extra = {}) => ({ colorAt, strokeColor, ...extra });
const frame = (o = {}) => ({ timestamp: 0, spectrum: [], bass: 0, mid: 0, treble: 0, power: 0, centroid: 0, onset: false, ...o });

/** Runs `steps` steps, one frame per step from `frameAt(i)`; returns every step's splats. */
function run(frameAt, steps, values = VALUES, seed = 7, extra) {
  const m = createMapping();
  const rng = createRng(seed);
  return Array.from({ length: steps }, (_, i) => m.step([frameAt(i)], values, rng, opts(extra)));
}

describe("createMapping", () => {
  test("silence gives no splats", () => {
    expect(run(() => frame(), 30).flat()).toEqual([]);
    expect(createMapping().step([], VALUES, createRng(1), opts())).toEqual([]);
  });

  test("an onset gives 3 large surge splats in the lower half, and none on the next step", () => {
    const steps = run((i) => frame({ bass: 0.8, power: 0.8, onset: i === 5 }), 7, { ...VALUES, midSwirl: 0, trebleSparkle: 0 });
    const surges = (s) => s.filter((x) => x.radiusScale === SURGE.radiusScale);
    expect(surges(steps[5])).toHaveLength(3);
    for (const s of surges(steps[5])) {
      expect(s.y).toBeLessThan(0.5);
      expect(s.dy).toBeGreaterThan(0);
    }
    expect(surges(steps[6])).toHaveLength(0);
    expect(steps.slice(0, 5).flatMap(surges)).toHaveLength(0);
  });

  test.each([
    ["bassPush", (s) => s.radiusScale >= 1.2],
    ["midSwirl", (s) => s.radiusScale === ORBIT.radiusScale],
    ["trebleSparkle", (s) => s.radiusScale === 0.35],
  ])("%s at 0 removes its splats", (key, isKind) => {
    const loud = (i) => frame({ bass: 0.9, mid: 0.9, treble: 0.9, power: 0.9, onset: i % 20 === 0 });
    expect(run(loud, 60).flat().some(isKind)).toBe(true);
    expect(run(loud, 60, { ...VALUES, [key]: 0 }).flat().some(isKind)).toBe(false);
  });

  test(`never more than ${MAX_SPLATS} splats in a step, even with every push at 2 and full levels`, () => {
    const all = run((i) => frame({ bass: 1, mid: 1, treble: 1, power: 1, onset: i % 12 === 0 }), 120, { ...VALUES, bassPush: 2, midSwirl: 2, trebleSparkle: 2, sensitivity: "high" });
    for (const s of all) expect(s.length).toBeLessThanOrEqual(MAX_SPLATS);
    expect(Math.max(...all.map((s) => s.length))).toBe(MAX_SPLATS);
  });

  test("Auto sensitivity: a copy 10 dB quieter gives the same splats", () => {
    const level = (i, k) => 0.75 + 0.2 * Math.sin(i / (7 + k));
    const loud = (i) => frame({ bass: level(i, 0), mid: level(i, 1), treble: level(i, 2), power: level(i, 3), onset: i % 30 === 0, centroid: 1500 });
    const quiet = (i) => {
      const f = loud(i);
      const d = 10 / 60; // −10 dB on the fixed scale
      return { ...f, bass: f.bass - d, mid: f.mid - d, treble: f.treble - d, power: f.power - d };
    };
    const auto = { ...VALUES, sensitivity: "auto" };
    const a = run(loud, 120, auto);
    const b = run(quiet, 120, auto);
    expect(b.map((s) => s.length)).toEqual(a.map((s) => s.length));
    // A fixed sensitivity shows the difference.
    const fa = run(loud, 120).flat().length;
    const fb = run(quiet, 120).flat().length;
    expect(fb).toBeLessThan(fa);
  });

  test("Color from brightness follows the centroid along the palette (100 Hz → start, 8 kHz → end)", () => {
    expect(centroidPosition(100)).toBe(0);
    expect(centroidPosition(8000)).toBeCloseTo(1, 9);
    expect(centroidPosition(0)).toBe(0);
    const midColour = (hz) => {
      const steps = run(() => frame({ mid: 0.8, power: 0.5, centroid: hz }), 40, { ...VALUES, bassPush: 0, trebleSparkle: 0, smoothing: 0 });
      return steps.at(-1)[0].color[0];
    };
    expect(midColour(100)).toBeCloseTo(0.25, 2);
    expect(midColour(8000)).toBeCloseTo(0.95, 2);
    expect(midColour(894)).toBeCloseTo(0.25 + 0.7 * 0.5, 2);
  });

  test("Color from palette cycle uses the stroke colours", () => {
    const steps = run(() => frame({ mid: 0.8, power: 0.5 }), 3, { ...VALUES, bassPush: 0, trebleSparkle: 0, colorFrom: "cycle" });
    expect(steps.map((s) => s[0].color[0])).toEqual([0, 1, 2]);
  });

  test("the amount of ink is (0.4 + 1.6·power)·strength, times the kind's factor", () => {
    const steps = run(() => frame({ mid: 0.8, power: 0.5 }), 40, { ...VALUES, bassPush: 0, trebleSparkle: 0, smoothing: 0 }, 7, { strength: 0.4 });
    const orbit = steps.at(-1)[0];
    expect(orbit.gain).toBeCloseTo((0.4 + 1.6 * 0.5) * 0.4 * ORBIT.gain, 3);
  });

  test("the same frames, settings and seed give the same splats", () => {
    const f = (i) => frame({ bass: 0.6, mid: 0.5, treble: 0.7, power: 0.6, onset: i % 9 === 0, centroid: 2000 });
    expect(run(f, 50, VALUES, 42)).toEqual(run(f, 50, VALUES, 42));
    expect(run(f, 50, VALUES, 42)).not.toEqual(run(f, 50, VALUES, 43));
  });

  test("reset() forgets levels, peaks and the swirl", () => {
    const m = createMapping();
    const rng = createRng(1);
    for (let i = 0; i < 20; i++) m.step([frame({ mid: 1, power: 1 })], VALUES, rng, opts());
    m.reset();
    expect(m.levels).toEqual({ bass: 0, mid: 0, treble: 0, power: 0 });
    expect(m.step([], VALUES, rng, opts())).toEqual([]);
  });

  // ---- quiet: still and empty ----
  const db = (x) => (x + 60) / 60; // dBFS → the fixed scale
  const noise = (level) => () => frame({ bass: db(level), mid: db(level), treble: db(level), power: db(level), centroid: 3000 });

  test(`room noise under the noise gate (default ${DEFAULT_NOISE_GATE_DB} dBFS) moves nothing, however long it lasts (Auto)`, () => {
    const steps = run(noise(-55), 1200, { ...VALUES, sensitivity: "auto" });
    expect(steps.flat()).toEqual([]);
  });

  test("the gate is a setting: −60 lets the same noise through, −35 holds back sound at −40 dBFS", () => {
    expect(run(noise(-55), 60, { ...VALUES, noiseGate: -60 }).flat().length).toBeGreaterThan(0);
    expect(run(noise(-40), 60, { ...VALUES, noiseGate: -35 }).flat()).toEqual([]);
    expect(run(noise(-40), 60, { ...VALUES, noiseGate: -45 }).flat().length).toBeGreaterThan(0);
  });

  test("after music, a quiet passage makes the fluid still within 2 s, and it stays still", () => {
    const loud = (i) => frame({ bass: 0.9, mid: 0.9, treble: 0.8, power: 0.9, onset: i % 30 === 0, centroid: 2000 });
    const steps = run((i) => (i < 120 ? loud(i) : noise(-55)()), 120 + 600, { ...VALUES, sensitivity: "auto" });
    expect(steps.slice(0, 120).flat().length).toBeGreaterThan(0);
    expect(steps.slice(120 + 120).flat()).toEqual([]);
  });

  test("the gate does not flicker: once open it stays open 2 dB under the threshold, and closes 4 dB under", () => {
    const m = createMapping();
    const rng = createRng(3);
    const at = (level) => m.step([frame({ mid: db(level), power: db(level), centroid: 1000 })], { ...VALUES, smoothing: 0 }, rng, opts());
    for (let i = 0; i < 20; i++) at(-44);
    for (let i = 0; i < 20; i++) expect(at(-47).length).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) at(-49);
    expect(at(-49)).toEqual([]);
  });

  test("with no new frame for a quarter of a second the last levels are not held, so the fluid settles", () => {
    const m = createMapping();
    const rng = createRng(3);
    for (let i = 0; i < 30; i++) m.step([frame({ bass: 0.8, mid: 0.8, treble: 0.6, power: 0.8, centroid: 1500 })], VALUES, rng, opts());
    const after = Array.from({ length: 120 }, () => m.step([], VALUES, rng, opts()));
    expect(after.slice(0, 5).flat().length).toBeGreaterThan(0); // held briefly (frames can come a step apart)
    expect(after.slice(90).flat()).toEqual([]);
  });
});


describe("which sounds count", () => {
  const SOUND_VALUES = { palette: "magma" }; // the module passes only the palette: every other value is the default
  const loud = (o = {}) => ({ timestamp: 0, spectrum: [], bass: 0.9, mid: 0.9, treble: 0.8, power: 0.9, centroid: 1500, onset: false, ...o });

  test("the room's noise, however loud, moves nothing; the same levels as a sound do", () => {
    const m1 = createMapping();
    const rng1 = createRng(2);
    const noise = Array.from({ length: 120 }, (_, i) => m1.step([loud({ soundActive: false, soundOnset: false, onset: i % 15 === 0 })], SOUND_VALUES, rng1, opts()));
    expect(noise.flat()).toEqual([]);
    const m2 = createMapping();
    const rng2 = createRng(2);
    const sounds = Array.from({ length: 120 }, (_, i) => m2.step([loud({ soundActive: true, soundOnset: i % 15 === 0 })], SOUND_VALUES, rng2, opts()));
    expect(sounds.flat().length).toBeGreaterThan(0);
  });

  test("surges come from sound onsets (a note or syllable starting), not from bass onsets", () => {
    const m = createMapping();
    const rng = createRng(2);
    const surges = (s) => s.filter((x) => x.radiusScale === SURGE.radiusScale).length;
    const byBass = m.step([loud({ soundActive: true, soundOnset: false, onset: true })], SOUND_VALUES, rng, opts());
    const bySound = m.step([loud({ soundActive: true, soundOnset: true, onset: false })], SOUND_VALUES, rng, opts());
    expect(surges(byBass)).toBe(0);
    expect(surges(bySound)).toBe(SURGE.count);
  });
});
