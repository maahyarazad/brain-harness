// The parity signal: 1 s of generated audio whose fft.c output is committed as a fixture, so the browser's analysis
// can be compared with the real program bin by bin (specs/006-sync-audio-visual/contracts/audio-analysis.md
// § testSignal.js, research R24).
//
// NO IMPORTS: web-client/scripts/makeFftFixture.js loads this file with Node built-ins only, and
// tests/Shared/TestSignal.cs makes the same signal in C#.
//
// Deterministic everywhere: only + − × ÷, comparisons, Math.imul and Math.floor of exact values, and numeric-literal
// constants. No Math.sin, cos, exp, log, pow or random, whose last bits can differ between JavaScript engines. Basic
// IEEE arithmetic is exact and the same in every engine, so the float32 samples are bit-identical in Node, jsdom and
// every browser.

export const PARITY_SAMPLES = 44100;

/** The segments, in samples [from, to). Every one after the silence sits on white noise at RMS −70 dBFS. */
export const PARITY_SEGMENTS = Object.freeze([
  { from: 0, to: 2205, kind: "digital silence" },
  { from: 2205, to: 8820, kind: "white noise, RMS -30 dBFS" },
  { from: 8820, to: 13230, kind: "impulse train, one every 441 samples (100 Hz), amplitude 0.5" },
  { from: 13230, to: 17640, kind: "square wave, period 100 samples (441 Hz), amplitude 0.25" },
  { from: 17640, to: 24255, kind: "triangle sweep from 200 Hz to 3 kHz, amplitude 0.3" },
  // Sets a low noise floor, so the voice detector (FR-021) opens on the next segment: the parity check then has real
  // voiceActive and voiceOnset frames to compare.
  { from: 24255, to: 33075, kind: "room tone: the noise floor alone" },
  { from: 33075, to: 44100, kind: "voiced: a 140 Hz pulse train through resonators near 700 Hz and 1.2 kHz" },
]);

const NOISE_A = 0.054772255750516606; // uniform amplitude of white noise at RMS −30 dBFS: sqrt(3)·10^(−30/20)
const FLOOR_A = 0.00054772255750516611; // the same at RMS −70 dBFS
// Two-pole resonators with a 100 Hz bandwidth: y[n] = x[n] + c1·y[n−1] + c2·y[n−2], where c1 = 2r·cos(2πf/44100),
// c2 = −r² and r = exp(−π·100/44100). Precomputed once and written here as literals.
const RES_700 = [1.9759351410036821, -0.98585343080270793];
const RES_1200 = [1.9568500764505368, -0.98585343080270793];
const VOICE_GAIN = 0.01765989581278378; // the voiced segment then peaks near 0.25 (−12 dBFS)
const TWO_32 = 4294967296;

/** A 32-bit PRNG (mulberry32): integer operations only. Returns numbers in [0, 1). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / TWO_32;
  };
}

/** The parity signal: Float32Array(44100), mono, at 44,100 Hz. */
export function paritySignal() {
  const out = new Float32Array(PARITY_SAMPLES);
  const rand = mulberry32(0x5a17);
  let phase = 0; // the triangle's phase, as an integer in [0, 2^32)
  let a1 = 0;
  let a2 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let n = 0; n < PARITY_SAMPLES; n++) {
    if (n < 2205) continue; // digital silence
    let v = (2 * rand() - 1) * FLOOR_A;
    if (n < 8820) {
      v += (2 * rand() - 1) * NOISE_A;
    } else if (n < 13230) {
      if ((n - 8820) % 441 === 0) v += 0.5;
    } else if (n < 17640) {
      v += (n - 13230) % 100 < 50 ? 0.25 : -0.25;
    } else if (n < 24255) {
      const freq = 200 + (2800 * (n - 17640)) / 6615;
      phase = (phase + Math.floor((freq * TWO_32) / 44100 + 0.5)) % TWO_32;
      const p = phase / TWO_32;
      v += 0.3 * (p < 0.5 ? 4 * p - 1 : 3 - 4 * p);
    } else if (n >= 33075) {
      const x = (n - 33075) % 315 === 0 ? 1 : 0;
      const ya = x + RES_700[0] * a1 + RES_700[1] * a2;
      a2 = a1;
      a1 = ya;
      const yb = x + RES_1200[0] * b1 + RES_1200[1] * b2;
      b2 = b1;
      b1 = yb;
      v += VOICE_GAIN * (ya + yb);
    }
    out[n] = v;
  }
  return out;
}
