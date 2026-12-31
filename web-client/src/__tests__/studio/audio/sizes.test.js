// The smaller analysis (22,050 Hz, 512/256; server/media.config.jsonc) against the earlier one (44,100 Hz, 1024/512): the
// same sound must give the same voice detection and nearly the same levels. fftCpu.js reproduces fft.c at any size.
import { describe, expect, test } from "vitest";
import { createResampler } from "../../../studio/audio/resampler.js";
import { createFramer } from "../../../studio/audio/analysis/framer.js";
import { createCpuFft } from "../../../studio/audio/analysis/fftCpu.js";
import { createFeatureExtractor } from "../../../studio/audio/features.js";
import { createRng } from "../../../studio/core/rng.js";

const RATE = 48000; // the microphone's
const EARLIER = { sampleRate: 44100, fftSize: 1024, hopSize: 512 };
const NOW = { sampleRate: 22050, fftSize: 512, hopSize: 256 };

function analyse(samples, cfg) {
  const stream = createResampler({ fromRate: RATE, toRate: cfg.sampleRate }).push(samples);
  const fft = createCpuFft(cfg);
  const extract = createFeatureExtractor(cfg);
  return createFramer(cfg).push(stream).map((w, i) => extract(fft.analyse(w.samples), i));
}

/** Room noise throughout; from 1 s to 2.5 s, syllables: `pitch` Hz pulses through two formants, 4 a second. */
function speech(pitch, { gain = 1 } = {}) {
  const rng = createRng(pitch);
  const out = new Float32Array(3.5 * RATE);
  const formants = [[700, 0.12], [1800, 0.05]].map(([f, g]) => ({ r: Math.exp((-Math.PI * 90) / RATE), w: (2 * Math.PI * f) / RATE, g, a: 0, b: 0 }));
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = 0.0008 * (2 * rng() - 1);
    const open = t > 1 && t < 2.5 ? Math.max(0, Math.sin(2 * Math.PI * 4 * (t - 1))) : 0;
    const pulse = i % Math.round(RATE / pitch) === 0 ? open : 0;
    for (const f of formants) {
      const y = pulse * f.g * 4 + 2 * f.r * Math.cos(f.w) * f.a - f.r * f.r * f.b;
      f.b = f.a;
      f.a = y;
      out[i] += gain * y;
    }
  }
  return out;
}

const active = (frames) => frames.filter((f) => f.voiceActive).length;

describe("half the data, the same reactions", () => {
  test.each([[110, "a low voice"], [220, "a high voice"]])("%i Hz pitch (%s): voice found in the same places, levels nearly equal", (pitch) => {
    const sound = speech(pitch);
    const a = analyse(sound, EARLIER);
    const b = analyse(sound, NOW);
    expect(Math.abs(b.length - a.length)).toBeLessThanOrEqual(1);
    expect(active(a)).toBeGreaterThan(80);
    const n = Math.min(a.length, b.length);
    let differ = 0;
    const gap = { bass: 0, mid: 0, power: 0 };
    let voiced = 0;
    for (let i = 0; i < n; i++) {
      if (a[i].voiceActive !== b[i].voiceActive) differ++;
      if (!a[i].voiceActive) continue;
      voiced++;
      for (const k of Object.keys(gap)) gap[k] += Math.abs(a[i][k] - b[i][k]);
    }
    expect(differ).toBeLessThanOrEqual(4);
    for (const k of Object.keys(gap)) expect(gap[k] / voiced, k).toBeLessThan(0.03);
    expect(b.filter((f) => f.voiceOnset).length).toBeGreaterThanOrEqual(a.filter((f) => f.voiceOnset).length - 1);
  });

  test("hiss, however loud, and silence are still not voice", () => {
    const rng = createRng(5);
    const hiss = Float32Array.from({ length: 3 * RATE }, (_, i) => (i > RATE ? 0.3 : 0.0008) * (2 * rng() - 1));
    expect(active(analyse(hiss, NOW))).toBe(0);
    expect(active(analyse(new Float32Array(2 * RATE), NOW))).toBe(0);
  });
});
