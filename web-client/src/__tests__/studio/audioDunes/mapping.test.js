// Feature frames → the dunes' drive (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §9; task T126).
import { describe, expect, test } from "vitest";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { createDunesMapping, CALM, BURST_DECAY_S } from "../../../studio/visualizations/audioDunes/mapping.js";
import { centroidPosition } from "../../../studio/audio/levels.js";

const SECOND = 60; // steps

/** A voice frame (feature-dataset.md): every level `level`, with a spectrum, a centroid and optionally an onset. */
const voice = (level, extra = {}) => ({
  timestamp: 0,
  spectrum: Array.from({ length: 32 }, (_, i) => level * (0.5 + 0.5 * Math.sin(i))),
  bass: level,
  mid: level,
  treble: level,
  power: level,
  centroid: 1200,
  voiceActive: true,
  voiceOnset: false,
  ...extra,
});

const FIELDS = ["speed", "lift", "burst", "sparkle", "swell"];
const RANGE = { speed: [C.CALM_SPEED, C.MAX_SPEED], lift: [0.05, 1], burst: [0, 1], sparkle: [0, 1], swell: [1, 1.25] };

function expectCalm(drive, tolerance = 0) {
  for (const f of FIELDS) {
    const [lo, hi] = RANGE[f];
    expect(Math.abs(drive[f] - CALM[f]), f).toBeLessThanOrEqual(tolerance * (hi - lo));
  }
  expect(drive.voiced).toBe(false);
  expect([...drive.bands].every((b) => b === 0)).toBe(true);
}

describe("the dunes mapping", () => {
  test("with no frames, the drive is calm", () => {
    const m = createDunesMapping();
    for (let s = 0; s < 120; s++) {
      const d = m.step([]);
      expectCalm(d);
      expect(d.tint).toBe(0.5);
      expect(d.bands).toBeInstanceOf(Float32Array);
      expect(d.bands).toHaveLength(32);
    }
    expect(CALM).toEqual({ speed: 0.6, lift: 0.05, burst: 0, sparkle: 0, swell: 1 });
  });

  test("a voiced onset frame sets burst to 1, and burst is under 0.01 after 2 s of silence", () => {
    const m = createDunesMapping();
    for (let s = 0; s < 10; s++) m.step([voice(0.6)]);
    expect(m.step([voice(0.6, { voiceOnset: true })]).burst).toBe(1);
    let d;
    for (let s = 0; s < 2 * SECOND; s++) d = m.step([]);
    expect(d.burst).toBeLessThan(0.01);
    expect(d.burst).toBeCloseTo(Math.exp(-2 / BURST_DECAY_S), 6);
  });

  test("frames that are not voice, however loud, keep the drive calm", () => {
    const m = createDunesMapping();
    for (let s = 0; s < 3 * SECOND; s++) {
      const d = m.step([voice(1, { voiceActive: false, voiceOnset: true, centroid: 9000 })]);
      expectCalm(d);
      expect(d.tint).toBe(0.5); // not even the tint moves
    }
  });

  test("speed, lift, sparkle and swell increase with their levels and stay within their ranges", () => {
    // The same history (a loud phrase sets the automatic sensitivity's peaks), then a steady level.
    const settle = (level) => {
      const m = createDunesMapping();
      for (let s = 0; s < 30; s++) m.step([voice(0.95)]);
      let d;
      for (let s = 0; s < 20; s++) d = m.step([voice(level)]);
      return d;
    };
    const levels = [0.45, 0.6, 0.75, 0.9];
    const drives = levels.map(settle);
    for (const f of ["speed", "lift", "sparkle", "swell"]) {
      for (let i = 1; i < drives.length; i++) expect(drives[i][f], f).toBeGreaterThan(drives[i - 1][f]);
      for (const d of drives) {
        expect(d[f]).toBeGreaterThanOrEqual(RANGE[f][0]);
        expect(d[f]).toBeLessThanOrEqual(RANGE[f][1]);
      }
    }
    // Full levels reach the full values.
    const m = createDunesMapping();
    let d;
    for (let s = 0; s < SECOND; s++) d = m.step([voice(1)]);
    expect(d.speed).toBeCloseTo(C.MAX_SPEED, 2);
    expect(d.lift).toBeCloseTo(1, 2);
    expect(d.sparkle).toBeCloseTo(1, 2);
    expect(d.swell).toBeCloseTo(1.25, 2);
  });

  test("every field stays within its range for random frames", () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const m = createDunesMapping();
    for (let s = 0; s < 2000; s++) {
      const frames = rnd() < 0.3 ? [] : [voice(rnd(), { voiceActive: rnd() < 0.8, voiceOnset: rnd() < 0.05, centroid: 100 + 8000 * rnd() })];
      const d = m.step(frames);
      for (const f of FIELDS) {
        expect(d[f]).toBeGreaterThanOrEqual(RANGE[f][0]);
        expect(d[f]).toBeLessThanOrEqual(RANGE[f][1]);
      }
      expect(d.tint).toBeGreaterThanOrEqual(0);
      expect(d.tint).toBeLessThanOrEqual(1);
      for (const b of d.bands) expect(b >= 0 && b <= 1).toBe(true);
    }
  });

  test("bands is the newest voiced frame's spectrum, and zeros when not voiced", () => {
    const m = createDunesMapping();
    const a = voice(0.7);
    const b = voice(0.8, { spectrum: Array.from({ length: 32 }, (_, i) => i / 31) });
    m.step([a]);
    const d = m.step([a, b]);
    expect(d.voiced).toBe(true);
    expect([...d.bands]).toEqual(b.spectrum.map((x) => Math.fround(x)));
    expect([...m.step([voice(0.8, { voiceActive: false })]).bands].every((x) => x === 0)).toBe(true);
    expect([...m.step([voice(0.01)]).bands].every((x) => x === 0)).toBe(true); // under the noise gate
  });

  test("the tint follows the voice's brightness and holds while quiet", () => {
    const m = createDunesMapping();
    let d;
    for (let s = 0; s < 2 * SECOND; s++) d = m.step([voice(0.7, { centroid: 4000 })]);
    expect(d.tint).toBeCloseTo(centroidPosition(4000), 3);
    for (let s = 0; s < 20; s++) d = m.step([]); // past the 15-step hold, during which the last frame still counts
    const held = d.tint;
    for (let s = 0; s < 3 * SECOND; s++) d = m.step([]);
    expect(d.tint).toBe(held);
    for (let s = 0; s < SECOND; s++) d = m.step([voice(0.7, { voiceActive: false, centroid: 300 })]); // noise: no change
    expect(d.tint).toBe(held);
  });

  test("after 3 s of silence, every field is within 1% of its calm value (SC-015)", () => {
    for (const silence of [[], [voice(0.005, { voiceActive: false })]]) {
      const m = createDunesMapping();
      for (let s = 0; s < 2 * SECOND; s++) m.step([voice(1, { voiceOnset: s % 20 === 0 })]);
      let d;
      for (let s = 0; s < 3 * SECOND; s++) d = m.step(silence);
      expectCalm(d, 0.01);
    }
  });

  test("the same frames give the same drive, and reset() starts afresh", () => {
    const frames = Array.from({ length: 300 }, (_, s) => (s % 7 === 0 ? [] : [voice((s % 50) / 50, { voiceOnset: s % 45 === 1, centroid: 300 + 20 * s })]));
    const a = createDunesMapping();
    const b = createDunesMapping();
    const da = frames.map((f) => a.step(f));
    const db = frames.map((f) => b.step(f));
    expect(db).toEqual(da);
    a.reset();
    expect(frames.map((f) => a.step(f))).toEqual(da);
  });

  test("levels are available for the readouts", () => {
    const m = createDunesMapping();
    for (let s = 0; s < 30; s++) m.step([voice(0.8)]);
    expect(Object.keys(m.levels).sort()).toEqual(["bass", "mid", "power", "treble"]);
    expect(m.levels.power).toBeGreaterThan(0.5);
  });
});
