// The CPU engine (specs/006-sync-audio-visual/contracts/audio-analysis.md § fftCpu.js, research R23): fft.c's
// analysis in JavaScript. A symmetric Hann window, then an iterative radix-2 complex FFT (decimation in time) in
// double precision, then the raw magnitudes of bins 0…N/2, as fft.c writes them. It is the fallback when the GLSL
// engine cannot run, and the reference the GLSL engine is tested against. Pure and deterministic.

/** The symmetric Hann window of fft.c: 0.5·(1 − cos(2πi/(N−1))), in double precision. */
export function windowTable(N) {
  const w = new Float64Array(N);
  for (let i = 0; i < N; i++) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
  return w;
}

/** Twiddle factors e^(−2πi·m/N) for m < N/2, interleaved as [cos, sin, cos, sin, …] (length N). */
export function twiddleTable(N) {
  const t = new Float64Array(N);
  for (let m = 0; m < N / 2; m++) {
    const a = (-2 * Math.PI * m) / N;
    t[2 * m] = Math.cos(a);
    t[2 * m + 1] = Math.sin(a);
  }
  return t;
}

/**
 * @param {{ fftSize: number }} o
 * @returns {{ analyse(samples: Float32Array, out?: Float32Array): Float32Array }}
 */
export function createCpuFft({ fftSize }) {
  const N = fftSize;
  if (N < 2 || (N & (N - 1)) !== 0) throw new Error("fftSize must be a power of two");
  const bins = N / 2 + 1;
  const win = windowTable(N);
  const tw = twiddleTable(N);
  const bits = Math.log2(N);
  const rev = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const re = new Float64Array(N);
  const im = new Float64Array(N);

  function analyse(samples, out = new Float32Array(bins)) {
    if (samples.length !== N) throw new Error(`expected ${N} samples, got ${samples.length}`);
    for (let i = 0; i < N; i++) {
      re[rev[i]] = samples[i] * win[i];
      im[rev[i]] = 0;
    }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1;
      const step = N / size; // e^(−2πi·k/size) = twiddle m = k·N/size
      for (let start = 0; start < N; start += size) {
        for (let k = 0; k < half; k++) {
          const m = 2 * k * step;
          const wr = tw[m];
          const wi = tw[m + 1];
          const a = start + k;
          const b = a + half;
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
    for (let k = 0; k < bins; k++) out[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    return out;
  }

  return { analyse };
}
