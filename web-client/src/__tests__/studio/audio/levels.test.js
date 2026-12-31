// The level rules both Sync Audio Visual visualizations share (specs/006-sync-audio-visual/contracts/audio-client.md
// § levels.js, contracts/audio-fluid-module.md §5; task T125). The expected numbers are those of
// audioFluid/mapping.js as it was before the rules moved out of it.
import { describe, expect, test } from "vitest";
import { createLevels, centroidPosition, fixedScale, DEFAULT_NOISE_GATE_DB } from "../../../studio/audio/levels.js";

const DT = 1 / 60;
const VALUES = { sensitivity: "medium", smoothing: 0.5 };
const frame = (o = {}) => ({ timestamp: 0, spectrum: [], bass: 0, mid: 0, treble: 0, power: 0, centroid: 0, onset: false, ...o });
const sounding = (o = {}) => frame({ sound: 0.8, soundActive: true, soundOnset: false, ...o });
const level = (x) => ({ bass: x, mid: x, treble: x, power: x });

/** Runs one frame per step (or none where `frameAt` gives null) and returns every step's result. */
function run(frameAt, steps, values = VALUES, lv = createLevels()) {
  return Array.from({ length: steps }, (_, i) => {
    const f = frameAt(i);
    return lv.step(f ? [f] : [], values);
  });
}

describe("the noise gate", () => {
  test("defaults to −45 dBFS of power: 0.25 on the fixed scale", () => {
    expect(DEFAULT_NOISE_GATE_DB).toBe(-45);
    expect(fixedScale(-45)).toBeCloseTo(0.25, 12);
    expect(fixedScale(-60)).toBe(0);
    expect(fixedScale(0)).toBe(1);
    expect(fixedScale(-90)).toBe(0);
    expect(fixedScale(6)).toBe(1);
  });

  test("opens at the gate and closes 3 dB (0.05) below it, so a level hovering between the two does not flicker", () => {
    const lv = createLevels();
    const at = (power) => lv.step([sounding({ ...level(power), power })], VALUES).gateOpen;
    expect(at(0.24)).toBe(false); // under the gate: closed
    expect(at(0.25)).toBe(true); // at the gate: opens
    expect(at(0.21)).toBe(true); // hovering between 0.20 and 0.25: stays open
    expect(at(0.23)).toBe(true);
    expect(at(0.205)).toBe(true);
    expect(at(0.199)).toBe(false); // 3 dB below: closes
    expect(at(0.24)).toBe(false); // and stays closed until the gate itself
    expect(at(0.25)).toBe(true);
  });

  test("a custom gate in dB moves both thresholds", () => {
    const lv = createLevels();
    const values = { ...VALUES, noiseGate: -30 }; // 0.5 on the fixed scale
    expect(lv.step([sounding(level(0.45))], values).gateOpen).toBe(false);
    expect(lv.step([sounding(level(0.5))], values).gateOpen).toBe(true);
    expect(lv.step([sounding(level(0.46))], values).gateOpen).toBe(true);
    expect(lv.step([sounding(level(0.44))], values).gateOpen).toBe(false);
  });
});

describe("which frames count", () => {
  test("frames with soundActive: false count as quiet, however loud", () => {
    const steps = run(() => frame({ ...level(1), soundActive: false, soundOnset: true, onset: true }), 60);
    for (const s of steps) {
      expect(s.gateOpen).toBe(false);
      expect(s.sounding).toBe(false);
      expect(s.onset).toBe(false);
    }
    const env = steps.at(-1).env;
    expect(env.bass + env.mid + env.treble + env.power).toBe(0);
  });

  test("frames without the field (the demonstration) count as sound, and take their onsets from `onset`", () => {
    const steps = run((i) => frame({ ...level(0.8), onset: i === 3 }), 6);
    expect(steps.every((s) => s.sounding)).toBe(true);
    expect(steps.map((s) => s.onset)).toEqual([false, false, false, true, false, false]);
    expect(steps.at(-1).env.power).toBeGreaterThan(0.5);
  });

  test("a frame's onset comes from soundOnset, not from the bass onset", () => {
    const steps = run((i) => sounding({ ...level(0.8), onset: i === 1, soundOnset: i === 4 }), 6);
    expect(steps.map((s) => s.onset)).toEqual([false, false, false, false, true, false]);
  });

  test("no onset while the gate is closed", () => {
    const steps = run(() => sounding({ ...level(0.1), soundOnset: true }), 4);
    expect(steps.some((s) => s.onset)).toBe(false);
  });

  test("the levels, the gate and the colour come from what the sound adds to the background", () => {
    const rumble = { ...level(0.1), bass: 0.55, power: 0.55, centroid: 60 }; // −27 dBFS, nearly all of it bass
    const flute = { ...level(0), mid: 0.7, power: 0.7, centroid: 1500 };
    const over = run(() => sounding({ ...rumble, mid: 0.7, power: 0.72, above: flute }), 120, { sensitivity: "medium", smoothing: 0 });
    expect(over.at(-1).env).toMatchObject({ bass: 0, treble: 0 });
    expect(over.at(-1).env.mid).toBeCloseTo(0.7, 3);
    expect(over.at(-1).env.colour).toBeCloseTo(centroidPosition(1500), 3);
    // a sound that is hardly over the background stays under the gate, however loud the background
    expect(run(() => sounding({ ...rumble, above: level(0.1) }), 10).some((s) => s.gateOpen)).toBe(false);
  });

  test("the colour stays through a pause, when there is no sound to take it from", () => {
    const lv = createLevels();
    const values = { sensitivity: "medium", smoothing: 0 };
    run(() => sounding({ ...level(0.7), centroid: 2000 }), 60, values, lv);
    const pause = run(() => frame({ ...level(0.1), centroid: 90, soundActive: false, above: { ...level(0), centroid: 0 } }), 10, values, lv);
    expect(pause.at(-1).env.colour).toBeCloseTo(centroidPosition(2000), 2);
  });
});

describe("auto sensitivity", () => {
  const auto = { ...VALUES, sensitivity: "auto" };
  const sequence = (i, k) => 0.8 + 0.15 * Math.sin(i / (6 + k));
  const loud = (i) => sounding({ bass: sequence(i, 0), mid: sequence(i, 1), treble: sequence(i, 2), power: sequence(i, 3), centroid: 1200 });
  const quieter = (db) => (i) => {
    const f = loud(i);
    const d = db / 60;
    return { ...f, bass: f.bass - d, mid: f.mid - d, treble: f.treble - d, power: f.power - d };
  };

  test("a copy 30 dB quieter gives the same envelopes after 120 steps", () => {
    // The range is the 30 dB below the running peak, never reaching below the gate's closing point. So the copy is
    // mapped the same way while it stays above that point: the gate is out of the way (−90 dBFS, closing point −0.05),
    // and the loud sequence sits near full scale (0.96–1.00), so the copy (0.46–0.50) keeps its peak above 0.45.
    const ungated = { ...auto, noiseGate: -90 };
    const nearFull = (i) => {
      const v = (k) => 0.98 + 0.02 * Math.sin(i / (6 + k));
      return sounding({ bass: v(0), mid: v(1), treble: v(2), power: v(3), centroid: 1200 });
    };
    const copy = (i) => {
      const f = nearFull(i);
      return { ...f, bass: f.bass - 0.5, mid: f.mid - 0.5, treble: f.treble - 0.5, power: f.power - 0.5 };
    };
    const a = run(nearFull, 120, ungated);
    const b = run(copy, 120, ungated);
    expect(a.at(-1).env.power).toBeGreaterThan(0.5);
    for (const key of ["bass", "mid", "treble", "power"]) expect(b.at(-1).env[key]).toBeCloseTo(a.at(-1).env[key], 9);
  });

  test("a fixed sensitivity shows the difference", () => {
    const a = run(loud, 120);
    const b = run(quieter(10), 120);
    expect(b.at(-1).env.power).toBeLessThan(a.at(-1).env.power - 0.05);
  });

  test("nothing under the gate counts", () => {
    const steps = run(() => sounding(level(0.2)), 120, auto);
    expect(steps.at(-1).env).toMatchObject({ bass: 0, mid: 0, treble: 0, power: 0 });
  });

  test("full strength needs at least 15 dB (0.25) above the bottom", () => {
    // A steady level: the running peak equals it, so the span is the 0.25 minimum above the bottom, which is the
    // gate's closing point (0.20). 0.30 is 0.10 above it, 0.4 of full strength; 0.45 is 0.25 above it, full strength.
    const at = (x) => run(() => sounding(level(x)), 240, auto).at(-1).env.power;
    expect(at(0.3)).toBeCloseTo(0.4, 6);
    expect(at(0.44)).toBeCloseTo(0.96, 6);
    expect(at(0.45)).toBeCloseTo(1, 6);
  });
});

describe("attack and release", () => {
  /** The envelope after n steps of a step from 0 to `target` (or back), compared with 1 − exp(−n/60/τ). */
  test("the attack is 30 ms", () => {
    const steps = run(() => sounding(level(0.6)), 10, { sensitivity: "medium", smoothing: 0.5 });
    const target = 0.6; // medium: gain 1
    for (const n of [1, 10]) expect(steps[n - 1].env.power).toBeCloseTo(target * (1 - Math.exp(-n * DT / 0.03)), 9);
  });

  test.each([0, 0.5, 1])("the release is 30 ms + smoothing × 600 ms (smoothing %s)", (smoothing) => {
    const values = { sensitivity: "medium", smoothing };
    const lv = createLevels();
    for (let i = 0; i < 120; i++) lv.step([sounding(level(0.6))], values); // fully risen
    const start = lv.step([sounding(level(0.6))], values).env.power;
    expect(start).toBeCloseTo(0.6, 6);
    const tau = 0.03 + smoothing * 0.6;
    const after = [];
    for (let n = 1; n <= 10; n++) after.push(lv.step([sounding(level(0))], values).env.power);
    for (const n of [1, 10]) expect(after[n - 1]).toBeCloseTo(start * Math.exp(-n * DT / tau), 9);
  });
});

describe("the hold", () => {
  test("the last frame is held for 15 steps and dropped after that", () => {
    const lv = createLevels();
    for (let i = 0; i < 30; i++) lv.step([sounding(level(0.8))], VALUES);
    const held = [];
    for (let i = 0; i < 17; i++) held.push(lv.step([], VALUES));
    for (let i = 0; i < 15; i++) {
      expect(held[i].held, `step ${i + 1} without a frame`).not.toBeNull();
      expect(held[i].gateOpen).toBe(true);
    }
    expect(held[15].held).toBeNull();
    expect(held[15].gateOpen).toBe(false);
    expect(held[16].held).toBeNull();
  });
});

describe("colour and reset", () => {
  test("the colour follows the centroid on a log scale (100 Hz → 0, 8 kHz → 1)", () => {
    expect(centroidPosition(100)).toBe(0);
    expect(centroidPosition(8000)).toBeCloseTo(1, 9);
    expect(centroidPosition(0)).toBe(0);
    expect(centroidPosition(NaN)).toBe(0);
    const steps = run(() => sounding({ ...level(0.8), centroid: 800 }), 120, { sensitivity: "medium", smoothing: 0 });
    expect(steps.at(-1).env.colour).toBeCloseTo(centroidPosition(800), 6);
  });

  test("reset() clears everything", () => {
    const lv = createLevels();
    const fresh = createLevels();
    for (let i = 0; i < 50; i++) lv.step([sounding({ ...level(0.9), centroid: 2000, soundOnset: i % 10 === 0 })], { ...VALUES, sensitivity: "auto" });
    lv.reset();
    const seq = (i) => [sounding({ ...level(0.3 + 0.01 * i), centroid: 500 })];
    for (let i = 0; i < 20; i++) expect(lv.step(seq(i), { ...VALUES, sensitivity: "auto" })).toEqual(fresh.step(seq(i), { ...VALUES, sensitivity: "auto" }));
  });
});
