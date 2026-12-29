// Converts the capture stream to the server's sample rate (specs/006-sync-audio-visual/research.md R10).
// Streaming linear interpolation: the read position and the last input sample carry over between
// push() calls, so cutting the input into batches anywhere gives the same output.
// Going down in rate, a low-pass filter comes first: without it, sounds above half the new rate (an "s" has plenty)
// would come back as false lower tones. It delays the sound by 31 input samples, about 0.7 ms.

const TAPS = 63;
/** Where the filter cuts, as a share of the new rate; it is closed by about half the new rate. */
const CUTOFF = 0.45;

/** A windowed-sinc low-pass (Hamming), with a gain of 1 at 0 Hz. */
function lowPass(cutoff) {
  const mid = (TAPS - 1) / 2;
  const h = Float64Array.from({ length: TAPS }, (_, i) => {
    const x = i - mid;
    const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
    return sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (TAPS - 1)));
  });
  const sum = h.reduce((a, b) => a + b, 0);
  return h.map((v) => v / sum);
}

/**
 * @param {{ fromRate: number, toRate: number }} rates
 * @returns {{ push(samples: Float32Array): Float32Array, reset(): void }}
 */
export function createResampler({ fromRate, toRate }) {
  if (!(fromRate > 0) || !(toRate > 0)) throw new Error("sample rates must be positive");
  const same = fromRate === toRate;
  const step = fromRate / toRate; // input samples per output sample
  // Read position relative to the start of the next input batch. -1 means "between the last sample
  // of the previous batch and the first of this one".
  let pos = 0;
  let last = 0;
  const taps = toRate < fromRate ? lowPass((CUTOFF * toRate) / fromRate) : null;
  let tail = new Float32Array(TAPS - 1); // the input samples before this batch

  function filter(samples) {
    const all = new Float32Array(tail.length + samples.length);
    all.set(tail);
    all.set(samples, tail.length);
    const out = new Float32Array(samples.length);
    for (let i = 0; i < out.length; i++) {
      let sum = 0;
      for (let k = 0; k < TAPS; k++) sum += taps[k] * all[i + k]; // the filter is symmetric
      out[i] = sum;
    }
    tail = all.slice(all.length - tail.length);
    return out;
  }

  function push(input) {
    if (same) return Float32Array.from(input);
    const samples = taps ? filter(input) : input;
    const n = samples.length;
    if (n === 0) return new Float32Array(0);
    // Outputs whose positions fall in [pos, n - 1): each needs y[i] and y[i + 1], with y[-1] = last.
    const count = Math.max(0, Math.ceil((n - 1 - pos) / step));
    const out = new Float32Array(count);
    let p = pos;
    for (let j = 0; j < count; j++, p += step) {
      const i = Math.floor(p);
      const frac = p - i;
      const a = i < 0 ? last : samples[i];
      const b = samples[i + 1];
      out[j] = a + (b - a) * frac;
    }
    pos = p - n;
    last = samples[n - 1];
    return out;
  }

  function reset() {
    pos = 0;
    last = 0;
    tail.fill(0);
  }

  return { push, reset };
}
