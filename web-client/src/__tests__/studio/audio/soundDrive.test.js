// The levels that the Kaleidoscope and the sound versions share (specs/010-studio-library-wiki/data-model.md §4).
import { describe, expect, test } from "vitest";
import { createSoundDrive, MAX_LEVEL, soundGateFor } from "../../../studio/audio/soundDrive.js";

const sound = (o = {}) => ({ timestamp: 0, bass: 0.9, mid: 0.6, treble: 0.3, power: 0.8, centroid: 1000, onset: false, soundActive: true, soundOnset: false, ...o });
const SILENCE = { bass: 0, mid: 0, treble: 0, beat: 0, ping: 0 };

// The Kaleidoscope's numbers from before this file existed: [step, low, middle, bright]. The sound goes on for 45 steps,
// with other levels from step 21, and then stops.
const BEFORE = [
  [{}, [[1, 0.195762, 0.195762, 0.178374], [6, 0.844957, 0.844957, 0.769907], [20, 0.999413, 0.999413, 0.910644], [30, 0.666739, 0.999991, 0.996297], [45, 0.33303, 1, 0.999992], [60, 0.214926, 1, 1], [90, 0.049245, 0.23703, 0.23703]]],
  [{ bass: 3, mid: 2, treble: 1.5, sensitivity: 2.5 }, [[1, 0.818994, 0.545996, 0.409497], [6, 2.660061, 1.773374, 1.330031], [20, 2.998844, 1.99923, 1.499422], [30, 2.546666, 1.999988, 1.499991], [45, 1.92979, 2, 1.5], [60, 1.621431, 2, 1.5], [90, 0.897791, 1.122177, 0.841633]]],
  [{ bass: 0, mid: 1, treble: 0.5 }, [[1, 0, 0.195762, 0.089187], [6, 0, 0.844957, 0.384954], [20, 0, 0.999413, 0.455322], [30, 0, 0.999991, 0.498148], [45, 0, 1, 0.499996], [60, 0, 1, 0.5], [90, 0, 0.23703, 0.118515]]],
];

test.each(BEFORE)("with %o the levels are those the Kaleidoscope always had", (strengths, rows) => {
  const drive = createSoundDrive();
  const seen = new Map();
  for (let i = 1; i <= 90; i++) seen.set(i, drive.step(i <= 45 ? [sound(i > 20 ? { bass: 0.4, treble: 0.7 } : {})] : [], strengths));
  for (const [i, bass, mid, treble] of rows) {
    const got = seen.get(i);
    expect([got.bass, got.mid, got.treble].map((x) => +x.toFixed(6)), `step ${i}`).toEqual([bass, mid, treble]);
  }
});

test("silence and the room's noise give 0", () => {
  const drive = createSoundDrive();
  expect(drive.step([])).toEqual(SILENCE);
  for (let i = 0; i < 60; i++) expect(drive.step([sound({ soundActive: false, onset: true })])).toEqual(SILENCE);
});

test("2 s after a sound everything is 0 again, at any strength", () => {
  for (const settings of [{}, { bass: 3, mid: 3, treble: 3, sensitivity: 3 }]) {
    const drive = createSoundDrive();
    for (let i = 0; i < 120; i++) drive.step([sound({ treble: 0.9 })], settings);
    let out;
    for (let i = 0; i < 120; i++) out = drive.step([], settings);
    for (const key of ["bass", "mid", "treble"]) expect(out[key], key).toBeLessThan(0.01);
  }
});

describe("beats and bright sounds", () => {
  test("a low beat is there for one step, as strong as it sounds, and a strength of 0 switches it off", () => {
    const beats = (settings) => {
      const drive = createSoundDrive();
      const at = [];
      for (let i = 1; i <= 120; i++) if (drive.step([sound({ onset: i % 40 === 0 })], settings).beat) at.push(i);
      return at;
    };
    expect(beats({})).toEqual([40, 80, 120]);
    expect(beats({ bass: 0 })).toEqual([]);
    const strength = (bass, settings) => createSoundDrive().step([sound({ bass, onset: true })], settings).beat;
    expect(strength(0.9)).toBeGreaterThan(0.9); // at once: the level has only begun to rise
    expect(strength(0.4)).toBeLessThan(0.6);
    expect(strength(0.9, { bass: 3 })).toBeGreaterThan(2.7);
  });

  test("a beat is not lost when two frames arrive at once", () => {
    const drive = createSoundDrive();
    expect(drive.step([sound({ onset: true }), sound()]).beat).toBeGreaterThan(0);
    expect(drive.step([sound()]).beat).toBe(0);
  });

  test("bright sounds count when they start, at most four a second, and a steady hiss does not", () => {
    const pings = (treble, settings) => {
      const drive = createSoundDrive();
      let n = 0;
      for (let i = 0; i < 600; i++) if (drive.step([sound({ treble: treble(i) })], settings).ping) n++;
      return n;
    };
    const hat = (every) => (i) => (i % every < 4 ? 0.7 : 0.1);
    expect(pings(hat(30))).toBe(20);
    expect(pings(hat(8))).toBeLessThanOrEqual(40);
    expect(pings(hat(8))).toBeGreaterThan(15);
    expect(pings(() => 0.7)).toBe(1);
    expect(pings(hat(30), { treble: 0 })).toBe(0);
  });
});

test("the strongest setting stays at the limit, and reset starts afresh", () => {
  const drive = createSoundDrive();
  let out;
  for (let i = 0; i < 120; i++) out = drive.step([sound()], { bass: 50, mid: 3, treble: 3 });
  for (const key of ["bass", "mid", "treble"]) expect(out[key]).toBeLessThanOrEqual(MAX_LEVEL);
  expect(drive.levels.bass).toBeGreaterThan(0.5);
  drive.reset();
  expect(drive.step([])).toEqual(SILENCE);
  expect(drive.levels).toEqual({ bass: 0, mid: 0, treble: 0, power: 0 });
});

test("Sensitivity lowers the sound detector's gate by up to 10 dB", () => {
  expect([1, 1.5, 2, 3].map(soundGateFor)).toEqual([-45, -50, -55, -55]);
});
