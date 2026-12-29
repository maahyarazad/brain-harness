// Converts the capture stream to the server's sample rate (specs/006-sync-audio-visual/research.md R10).
// Streaming linear interpolation: the read position and the last input sample carry over between
// push() calls, so cutting the input into batches anywhere gives the same output.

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

  function push(samples) {
    if (same) return Float32Array.from(samples);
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
  }

  return { push, reset };
}
