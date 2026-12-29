// specs/006-sync-audio-visual/contracts/audio-fluid-module.md §6 (task T042); moved with demo.js to audio/ (T114)
import { expect, test } from "vitest";
import { demoFrame, DEMO_ONSET_EVERY } from "../../../studio/audio/demo.js";

test("deterministic for a step and a seed", () => {
  expect(demoFrame(123, 9)).toEqual(demoFrame(123, 9));
  expect(demoFrame(123, 9)).not.toEqual(demoFrame(123, 10));
});

test("a bass onset exactly every 45 steps", () => {
  const onsets = [];
  for (let s = 0; s < 400; s++) if (demoFrame(s, 3).onset) onsets.push(s);
  expect(onsets.length).toBeGreaterThanOrEqual(8);
  for (let i = 1; i < onsets.length; i++) expect(onsets[i] - onsets[i - 1]).toBe(DEMO_ONSET_EVERY);
});

test("levels stay in 0..1, the timestamp is step / 60, and the centroid stays in 300 Hz..3 kHz", () => {
  for (let s = 0; s < 2400; s += 7) {
    const f = demoFrame(s, 5);
    for (const k of ["bass", "mid", "treble", "power"]) {
      expect(f[k]).toBeGreaterThanOrEqual(0);
      expect(f[k]).toBeLessThanOrEqual(1);
    }
    expect(f.spectrum).toHaveLength(32);
    expect(f.timestamp).toBeCloseTo(s / 60, 9);
    expect(f.centroid).toBeGreaterThanOrEqual(299.9);
    expect(f.centroid).toBeLessThanOrEqual(3000.1);
  }
});
