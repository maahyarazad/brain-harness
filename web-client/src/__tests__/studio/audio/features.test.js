// specs/006-sync-audio-visual/contracts/feature-dataset.md § Known answers (task T009)
import { describe, expect, test } from "vitest";
import { createFeatureExtractor, scaleFactors, spectrumBands, fixedScale, VOICE_GATE_DB } from "../../../studio/audio/features.js";

const CFG = { sampleRate: 44100, fftSize: 1024, hopSize: 512 };
const BINS = 513;
const BIN_HZ = 44100 / 1024;
const FULL = 1023 / 4; // raw magnitude of a full-scale sine at a bin centre (255.75)

/** Raw magnitudes with the given scaled values (m = 1 is a full-scale sine). */
function raw(entries) {
  const r = new Float32Array(BINS);
  for (const [k, m] of entries) r[k] = (m * (k === 0 || k === 512 ? 1023 / 2 : 1023 / 4));
  return r;
}

describe("scaling", () => {
  test("raw magnitudes are scaled by 4/1023, and by 2/1023 at the first and last bin", () => {
    const f = scaleFactors(1024);
    expect(f).toHaveLength(BINS);
    expect(f[1]).toBeCloseTo(4 / 1023, 9);
    expect(f[256]).toBeCloseTo(4 / 1023, 9);
    expect(f[0]).toBeCloseTo(2 / 1023, 9);
    expect(f[512]).toBeCloseTo(2 / 1023, 9);
    expect(FULL * f[23]).toBeCloseTo(1, 6);
  });

  test("the fixed scale maps 0 dBFS to 1 and −60 dBFS to 0", () => {
    expect(fixedScale(0)).toBe(1);
    expect(fixedScale(-60)).toBe(0);
    expect(fixedScale(-90)).toBe(0);
    expect(fixedScale(-30)).toBeCloseTo(0.5, 9);
  });
});

describe("known answers (44.1 kHz, FFT 1024)", () => {
  test("all zeros: every level 0, centroid 0, no onset", () => {
    const fr = createFeatureExtractor(CFG)(new Float32Array(BINS), 0);
    expect(fr).toMatchObject({ bass: 0, mid: 0, treble: 0, power: 0, centroid: 0, onset: false, timestamp: 0 });
    expect(fr.spectrum).toHaveLength(32);
    expect(fr.spectrum.every((v) => v === 0)).toBe(true);
  });

  test("a full-scale sine at bin 23 (1 kHz): mid = 1, bass = treble = 0, centroid ≈ 990.5 Hz", () => {
    const r = new Float32Array(BINS);
    r[23] = FULL;
    const fr = createFeatureExtractor(CFG)(r, 0);
    expect(fr.mid).toBeCloseTo(1, 6);
    expect(fr.bass).toBe(0);
    expect(fr.treble).toBe(0);
    expect(fr.power).toBeCloseTo(1, 6);
    expect(fr.centroid).toBeCloseTo(23 * BIN_HZ, 6);
    expect(fr.centroid).toBeCloseTo(990.5, 1);
  });

  test("m = 0.001 at bin 2 (86 Hz) gives bass 0; m = 0.1 gives bass ≈ 0.667", () => {
    expect(createFeatureExtractor(CFG)(raw([[2, 0.001]]), 0).bass).toBeCloseTo(0, 6);
    expect(createFeatureExtractor(CFG)(raw([[2, 0.1]]), 0).bass).toBeCloseTo(2 / 3, 6);
  });

  test("equal magnitude in bins 23 and 46 puts the centroid midway", () => {
    const fr = createFeatureExtractor(CFG)(raw([[23, 0.5], [46, 0.5]]), 0);
    expect(fr.centroid).toBeCloseTo(((23 + 46) / 2) * BIN_HZ, 6);
  });

  test("treble picks up a tone at 8 kHz", () => {
    const k = Math.round(8000 / BIN_HZ);
    const fr = createFeatureExtractor(CFG)(raw([[k, 1]]), 0);
    expect(fr.treble).toBeCloseTo(1, 6);
    expect(fr.mid).toBe(0);
  });

  test("the centroid is 0 below −70 dBFS", () => {
    expect(createFeatureExtractor(CFG)(raw([[23, 0.0002]]), 0).centroid).toBe(0);
  });

  test("throws on the wrong number of bins", () => {
    expect(() => createFeatureExtractor(CFG)(new Float32Array(1025), 0)).toThrow(/513/);
  });
});

describe("32-band spectrum", () => {
  test("edges are log-spaced from 20 Hz to 20 kHz; every band has at least one bin", () => {
    const bands = spectrumBands(44100, 1024);
    expect(bands).toHaveLength(32);
    for (const b of bands) expect(b.length).toBeGreaterThanOrEqual(1);
    // The top band ends at 20 kHz: bin 464 (19.98 kHz) is in it, bin 465 (20.02 kHz) is not.
    expect(bands[31]).toContain(464);
    expect(bands.flat()).not.toContain(465);
  });

  test("a tone lands in the band that contains its frequency", () => {
    const fr = createFeatureExtractor(CFG)(raw([[23, 1]]), 0);
    const bands = spectrumBands(44100, 1024);
    const i = bands.findIndex((b) => b.includes(23));
    expect(fr.spectrum[i]).toBeCloseTo(1, 6);
    expect(fr.spectrum.filter((v) => v > 0.01).length).toBeLessThanOrEqual(2); // empty low bands may borrow bin 23
  });
});

describe("bass onsets", () => {
  const level = (db) => raw([[3, 10 ** (db / 20)]]); // bin 3 ≈ 129 Hz

  test("a step from −40 dB to −10 dB after 1 s of steady −40 dB is one onset, then none for 120 ms", () => {
    const x = createFeatureExtractor(CFG);
    const onsets = [];
    for (let i = 0; i < 86; i++) onsets.push(x(level(-40), 0).onset);
    expect(onsets.some(Boolean)).toBe(true); // the very first frame (from silence) counts as a rise
    expect(onsets.slice(1).some(Boolean)).toBe(false);
    expect(x(level(-10), 0).onset).toBe(true);
    const after = [];
    for (let i = 0; i < 11; i++) after.push(x(level(i % 2 ? -10 : -25), 0).onset); // rises of 15 dB, but within 120 ms
    expect(after.some(Boolean)).toBe(false);
  });

  test("small rises (≤ 3 dB) are not onsets", () => {
    const x = createFeatureExtractor(CFG);
    x(level(-20), 0);
    for (let i = 0; i < 40; i++) expect(x(level(i % 2 ? -20 : -22.5), 0).onset).toBe(false);
  });

  test("reset() forgets the onset history", () => {
    const x = createFeatureExtractor(CFG);
    x(level(-10), 0);
    x(level(-10), 0);
    x.reset();
    expect(x(level(-10), 0).onset).toBe(true);
  });
});

describe("voice detection (the visualization reacts to voice only)", () => {
  const BIN = 44100 / 1024;
  // A real microphone is never exactly silent: a quiet room at −70 dBFS (flat, so it never counts as voice itself).
  const silence = () => flat(-70);
  const digitalSilence = () => new Float32Array(513);
  /** A voice-like spectrum: harmonics of f0 up to 3 kHz with a falling envelope, at `db` dBFS in total. */
  function voiced(db = -20, f0 = 130) {
    const r = new Float32Array(513);
    const ks = [];
    for (let f = f0; f < 3000; f += f0) ks.push(Math.round(f / BIN));
    const amps = ks.map((_, i) => 1 / (1 + i));
    const scale = Math.sqrt(10 ** (db / 10) / amps.reduce((s, a) => s + a * a, 0));
    ks.forEach((k, i) => (r[k] += (amps[i] * scale * 1023) / 4));
    return r;
  }
  /** Equal energy in every bin of [loHz, hiHz): flat, like hiss or a fan. */
  function flat(db = -20, loHz = 80, hiHz = 4000) {
    const r = new Float32Array(513);
    const ks = [];
    for (let k = 0; k < 513; k++) if (k * BIN >= loHz && k * BIN < hiHz) ks.push(k);
    const m = Math.sqrt(10 ** (db / 10) / ks.length);
    for (const k of ks) r[k] = (m * 1023) / 4;
    return r;
  }
  const run = (x, spectra) => spectra.map((s) => x(s, 0));

  test("a voice after silence becomes active after 4 frames, and stays on for 15 frames after it stops", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 30 }, silence));
    const on = run(x, Array.from({ length: 30 }, () => voiced()));
    expect(on.slice(0, 3).some((f) => f.voiceActive)).toBe(false);
    expect(on.slice(3).every((f) => f.voiceActive)).toBe(true);
    const off = run(x, Array.from({ length: 30 }, silence));
    expect(off.slice(0, 14).every((f) => f.voiceActive)).toBe(true);
    expect(off.slice(15).some((f) => f.voiceActive)).toBe(false);
  });

  test("a syllable start is a voice onset", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 50 }, silence));
    const frames = run(x, [...Array.from({ length: 10 }, () => voiced(-50)), ...Array.from({ length: 10 }, () => voiced(-15))]);
    expect(frames.some((f) => f.voiceOnset)).toBe(true);
  });

  test("a click or tap (2 loud frames) does not count", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 30 }, silence));
    const frames = run(x, [voiced(-5), voiced(-5), ...Array.from({ length: 10 }, silence)]);
    expect(frames.some((f) => f.voiceActive)).toBe(false);
  });

  test("steady noise (a fan) does not count, even when loud, because it sets the noise floor", () => {
    const x = createFeatureExtractor(CFG);
    const frames = run(x, Array.from({ length: 200 }, () => voiced(-25)));
    expect(frames.some((f) => f.voiceActive)).toBe(false);
  });

  test("but a voice over that fan does", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 200 }, () => flat(-40)));
    const frames = run(x, Array.from({ length: 20 }, () => voiced(-20)));
    expect(frames.at(-1).voiceActive).toBe(true);
  });

  test("flat noise (hiss), hum below 80 Hz and hiss above 4 kHz do not count", () => {
    for (const s of [() => flat(-15), () => flat(-10, 20, 79), () => flat(-10, 4000, 16000)]) {
      const x = createFeatureExtractor(CFG);
      run(x, Array.from({ length: 30 }, silence));
      expect(run(x, Array.from({ length: 30 }, s)).some((f) => f.voiceActive)).toBe(false);
    }
  });

  test("a quiet voice under −45 dBFS does not count", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 30 }, silence));
    expect(run(x, Array.from({ length: 30 }, () => voiced(-50))).some((f) => f.voiceActive)).toBe(false);
  });

  // specs/007-kaleidoscope-random FR-026: a visualization can let softer voices count, for itself only.
  test("with a lower gate a voice at −50 dBFS counts, and hiss, hum and a voice close to the noise floor still do not", () => {
    const voiceGate = () => -55;
    const lower = (s, before = silence) => {
      const x = createFeatureExtractor({ ...CFG, voiceGate });
      run(x, Array.from({ length: 100 }, before));
      return run(x, Array.from({ length: 30 }, s)).some((f) => f.voiceActive);
    };
    expect(lower(() => voiced(-50))).toBe(true);
    expect(lower(() => voiced(-56))).toBe(false);
    expect(lower(() => flat(-50))).toBe(false);
    expect(lower(() => flat(-50, 20, 79))).toBe(false);
    expect(lower(() => flat(-50, 4000, 16000))).toBe(false);
    expect(lower(() => voiced(-50), () => flat(-57))).toBe(false);
  });

  test("the gate is asked at every frame, and is −45 dBFS when nobody sets one", () => {
    expect(VOICE_GATE_DB).toBe(-45);
    let gate = VOICE_GATE_DB;
    const x = createFeatureExtractor({ ...CFG, voiceGate: () => gate });
    run(x, Array.from({ length: 30 }, silence));
    expect(run(x, Array.from({ length: 20 }, () => voiced(-48))).some((f) => f.voiceActive)).toBe(false);
    gate = -55;
    expect(run(x, Array.from({ length: 4 }, () => voiced(-48))).at(-1).voiceActive).toBe(true);
    const usual = createFeatureExtractor(CFG);
    run(usual, Array.from({ length: 30 }, silence));
    expect(run(usual, Array.from({ length: 30 }, () => voiced(-46))).some((f) => f.voiceActive)).toBe(false);
  });

  test("the voice level is reported on the fixed scale, and reset() clears the detector", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 30 }, silence));
    const f = run(x, Array.from({ length: 10 }, () => voiced(-20))).at(-1);
    expect(f.voice).toBeCloseTo(2 / 3, 1);
    x.reset();
    expect(x(voiced(-20), 0).voiceActive).toBe(false);
  });

  // ---- quiet rooms (a regression: the floor used to start at the microphone's silent first frames) ----
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  /** Room noise from 80 Hz up with per-bin randomness like real noise: `shape(k)` relative power, `db` dBFS in 80 Hz–4 kHz. */
  function room(db, shape) {
    const r = new Float32Array(513);
    const p = [];
    let total = 0;
    for (let k = 1; k < 513; k++) {
      const f = k * BIN;
      p[k] = f < 80 ? 0 : shape(k) * -Math.log(rng() + 1e-9);
      if (f >= 80 && f < 4000) total += p[k];
    }
    const scale = 10 ** (db / 10) / total;
    for (let k = 1; k < 513; k++) r[k] = (Math.sqrt(p[k] * scale) * 1023) / 4;
    return r;
  }
  const SHAPES = { pink: (k) => 1 / k, brown: (k) => 1 / (k * k), "a fan with hum at 120 and 240 Hz": (k) => 1 / k + (k === 3 || k === 6 ? 30 : 0) };

  test.each(Object.entries(SHAPES))("a quiet room (%s noise), after the microphone's silent first frames, is never voice", (_, shape) => {
    for (const db of [-50, -40, -30]) {
      const x = createFeatureExtractor(CFG);
      run(x, Array.from({ length: 20 }, digitalSilence));
      const frames = run(x, Array.from({ length: 860 }, () => room(db, shape)));
      expect(frames.filter((f) => f.voiceActive)).toHaveLength(0);
      expect(frames.filter((f) => f.voiceOnset)).toHaveLength(0);
    }
  });

  test.each(Object.entries(SHAPES))("a quiet room (%s noise) is never voice with the lowest gate either", (_, shape) => {
    for (const db of [-55, -50, -40]) {
      const x = createFeatureExtractor({ ...CFG, voiceGate: () => -55 });
      run(x, Array.from({ length: 20 }, digitalSilence));
      expect(run(x, Array.from({ length: 860 }, () => room(db, shape))).filter((f) => f.voiceActive)).toHaveLength(0);
    }
  });

  test("a voice over room noise still counts, also right after the silent first frames", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 20 }, digitalSilence));
    run(x, Array.from({ length: 100 }, () => room(-45, SHAPES.pink)));
    const frames = run(x, Array.from({ length: 20 }, () => voiced(-20)));
    expect(frames.at(-1).voiceActive).toBe(true);
    expect(frames.some((f) => f.voiceOnset)).toBe(true);
  });

  test("nothing counts until a quarter of a second of real sound has set the floor", () => {
    const x = createFeatureExtractor(CFG);
    run(x, Array.from({ length: 50 }, digitalSilence));
    expect(run(x, Array.from({ length: 10 }, () => voiced(-20))).some((f) => f.voiceActive)).toBe(false);
  });
});

