// specs/006-sync-audio-visual/contracts/feature-dataset.md § Known answers (task T009)
import { describe, expect, test } from "vitest";
import { createFeatureExtractor, scaleFactors, spectrumBands, fixedScale, soundGroups, SOUND_GATE_DB, SOUND_GROUPS } from "../../../studio/audio/features.js";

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

describe("sound detection (specs/009-sound-kaleidoscope-downloads/contracts/sound-detection.md)", () => {
  const BIN = 44100 / 1024;
  // A real microphone is never exactly silent: a quiet room at −70 dBFS.
  const silence = () => flat(-70);
  const digitalSilence = () => new Float32Array(513);
  /** The spectrum of a note or a voice: harmonics of f0 up to 3 kHz with a falling envelope, at `db` dBFS in total. */
  function note(db = -20, f0 = 130) {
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
  const times = (n, spectrum) => Array.from({ length: n }, spectrum);
  const run = (x, spectra) => spectra.map((s) => x(s, 0));
  const heard = (frames) => frames.some((f) => f.soundActive);

  test("the ranges: 14, from the first bin up to 11,025 Hz, without a gap, the same at both sizes", () => {
    const groups = soundGroups(22050, 512);
    expect(groups).toHaveLength(SOUND_GROUPS);
    expect(groups[0][0]).toBe(1);
    expect(groups.at(-1)[1]).toBe(256);
    groups.forEach(([from, to], i) => {
      expect(to).toBeGreaterThan(from);
      if (i) expect(from).toBe(groups[i - 1][1]);
    });
    expect(soundGroups(44100, 1024)).toEqual(groups);
  });

  test("a sound after silence counts after 3 frames, and for 15 frames after it stops", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(30, silence));
    const on = run(x, times(30, () => note()));
    expect(heard(on.slice(0, 2))).toBe(false);
    expect(on.slice(2).every((f) => f.soundActive)).toBe(true);
    const off = run(x, times(30, silence));
    expect(off.slice(0, 14).every((f) => f.soundActive)).toBe(true);
    expect(heard(off.slice(14))).toBe(false);
  });

  test("it ends as well when the microphone then sends nothing but zeros", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(30, silence));
    expect(heard(run(x, times(10, () => note())))).toBe(true);
    expect(heard(run(x, times(30, digitalSilence)).slice(15))).toBe(false);
  });

  test("a syllable or note that starts is an onset, also the very first", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(50, silence));
    const first = run(x, times(40, () => note(-30)));
    expect(first.filter((f) => f.soundOnset)).toHaveLength(1);
    expect(first.findIndex((f) => f.soundOnset)).toBe(2); // the frame from which it counts
    expect(run(x, times(5, () => note(-15)))[0].soundOnset).toBe(true);
  });

  test("a click (2 loud frames) does not count", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(30, silence));
    expect(heard(run(x, [note(-5), note(-5), ...times(10, silence)]))).toBe(false);
  });

  test("a steady sound that is there from the start is background, even when loud", () => {
    expect(heard(run(createFeatureExtractor(CFG), times(200, () => note(-25))))).toBe(false);
  });

  test("a note over a fan counts", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(200, () => flat(-40)));
    expect(run(x, times(20, () => note(-20))).at(-1).soundActive).toBe(true);
  });

  test("hiss, a deep hum and a high hiss count too when they start in a quiet room", () => {
    for (const s of [() => flat(-15), () => flat(-10, 20, 79), () => flat(-10, 4000, 16000)]) {
      const x = createFeatureExtractor(CFG);
      run(x, times(30, silence));
      expect(heard(run(x, times(30, s)))).toBe(true);
    }
  });

  test("a sound under −45 dBFS does not count", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(30, silence));
    expect(heard(run(x, times(30, () => note(-50))))).toBe(false);
  });

  // specs/007-kaleidoscope-random FR-026: a visualization can let softer sounds count, for itself only.
  test("with a lower gate a sound at −50 dBFS counts; one under the gate or less than 9 dB over the background does not", () => {
    const lower = (s, before = silence) => {
      const x = createFeatureExtractor({ ...CFG, soundGate: () => -55 });
      run(x, times(100, before));
      return heard(run(x, times(30, s)));
    };
    expect(lower(() => note(-50))).toBe(true);
    expect(lower(() => note(-56))).toBe(false);
    expect(lower(() => flat(-46), () => flat(-54))).toBe(false);
    expect(lower(() => flat(-44), () => flat(-54))).toBe(true);
  });

  test("the gate is asked at every frame, and is −45 dBFS when nobody sets one", () => {
    expect(SOUND_GATE_DB).toBe(-45);
    let gate = SOUND_GATE_DB;
    const x = createFeatureExtractor({ ...CFG, soundGate: () => gate });
    run(x, times(30, silence));
    expect(heard(run(x, times(20, () => note(-48))))).toBe(false);
    gate = -55;
    expect(run(x, times(3, () => note(-48))).at(-1).soundActive).toBe(true);
    const usual = createFeatureExtractor(CFG);
    run(usual, times(30, silence));
    expect(heard(run(usual, times(30, () => note(-46))))).toBe(false);
  });

  test("the sound's level is reported on the fixed scale, and reset() clears the detector", () => {
    const x = createFeatureExtractor(CFG);
    expect(run(x, times(30, silence)).at(-1).sound).toBe(0);
    expect(run(x, times(10, () => note(-20))).at(-1).sound).toBeCloseTo(2 / 3, 2);
    x.reset();
    expect(x(note(-20), 0).soundActive).toBe(false);
  });

  describe("the levels above the background", () => {
    const EMPTY = { bass: 0, mid: 0, treble: 0, power: 0, centroid: 0 };

    test("are 0 while the background is learned and when there is nothing else", () => {
      const frames = run(createFeatureExtractor(CFG), times(60, () => flat(-28, 20, 11000)));
      for (const f of frames) {
        expect(f.above).toMatchObject(EMPTY);
        expect(f.above.spectrum).toEqual(new Array(32).fill(0));
        expect(f.bass).toBeGreaterThan(0.1); // the measured levels keep it
      }
    });

    test("are the measured ones for a sound in a quiet room", () => {
      const x = createFeatureExtractor(CFG);
      run(x, times(30, silence));
      const f = run(x, times(5, () => note(-20))).at(-1);
      for (const key of ["bass", "mid", "treble", "power"]) expect(f.above[key], key).toBeCloseTo(f[key], 2);
      expect(f.above.centroid / f.centroid).toBeCloseTo(1, 1);
      f.spectrum.forEach((v, i) => v > 0.3 && expect(f.above.spectrum[i]).toBeCloseTo(v, 1));
    });

    test("are those of the sound, within 3 dB, when there is rumble under it", () => {
      const rumble = flat(-28, 20, 250);
      const both = (sound) => rumble.map((v, k) => Math.hypot(v, sound[k]));
      const last = (sound) => {
        const x = createFeatureExtractor(CFG);
        run(x, times(100, () => rumble));
        return run(x, times(5, () => both(sound))).at(-1);
      };
      const drum = last(raw([[2, 0.2]]));
      expect(Math.abs(60 * (drum.above.bass - drum.bass))).toBeLessThan(3);
      const flute = last(raw([[23, 0.2]])); // no bass of its own
      expect(flute.bass).toBeCloseTo(fixedScale(-28), 2);
      expect(flute.above.bass).toBe(0);
      expect(flute.above.mid).toBeCloseTo(flute.mid, 3);
      expect(flute.above.centroid).toBeCloseTo(23 * BIN, 3);
    });
  });

  // ---- quiet rooms (a regression: the background used to start at the microphone's silent first frames) ----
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

  test.each(Object.entries(SHAPES))("a quiet room (%s noise), after the microphone's silent first frames, never counts", (_, shape) => {
    for (const db of [-50, -40, -30]) {
      const x = createFeatureExtractor(CFG);
      run(x, times(20, digitalSilence));
      const frames = run(x, times(860, () => room(db, shape)));
      expect(frames.filter((f) => f.soundActive || f.soundOnset)).toHaveLength(0);
    }
  });

  test.each(Object.entries(SHAPES))("a quiet room (%s noise) never counts with the lowest gate either", (_, shape) => {
    for (const db of [-55, -50, -40]) {
      const x = createFeatureExtractor({ ...CFG, soundGate: () => -55 });
      run(x, times(20, digitalSilence));
      expect(heard(run(x, times(860, () => room(db, shape))))).toBe(false);
    }
  });

  test("a sound over room noise counts, also right after the silent first frames", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(20, digitalSilence));
    run(x, times(100, () => room(-45, SHAPES.pink)));
    const frames = run(x, times(20, () => note(-20)));
    expect(frames.at(-1).soundActive).toBe(true);
    expect(frames.some((f) => f.soundOnset)).toBe(true);
  });

  test("nothing counts until a quarter of a second of real sound has set the background", () => {
    const x = createFeatureExtractor(CFG);
    run(x, times(50, digitalSilence));
    expect(heard(run(x, [...times(10, silence), ...times(12, () => note(-20))]))).toBe(false);
  });
});
