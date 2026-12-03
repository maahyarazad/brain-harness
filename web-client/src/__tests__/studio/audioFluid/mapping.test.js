// specs/006-sync-audio-visual/contracts/audio-fluid-module.md §5 (task T041)
import { describe, expect, test } from "vitest";
import { createMapping, centroidPosition, MAX_SPLATS, SURGE, ORBIT } from "../../../studio/visualizations/audioFluid/mapping.js";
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

  test("Auto sensitivity: a copy 30 dB quieter gives the same splats after 2 s", () => {
    const level = (i, k) => 0.75 + 0.2 * Math.sin(i / (7 + k));
    const loud = (i) => frame({ bass: level(i, 0), mid: level(i, 1), treble: level(i, 2), power: level(i, 3), onset: i % 30 === 0, centroid: 1500 });
    const quiet = (i) => {
      const f = loud(i);
      return { ...f, bass: f.bass - 0.5, mid: f.mid - 0.5, treble: f.treble - 0.5, power: f.power - 0.5 }; // −30 dB on the fixed scale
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
});
