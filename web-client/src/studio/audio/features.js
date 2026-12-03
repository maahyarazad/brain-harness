// Feature extraction from one spectrum (specs/006-sync-audio-visual/contracts/feature-dataset.md).
// The server's fft.c sends raw FFT magnitudes (symmetric Hann window of N = 1024). They are scaled here
// so that a full-scale sine at a bin centre reads 1.0, then turned into the levels the fluid uses and the
// dataset stores. Pure apart from its own onset state: no DOM, no clock, no randomness.

export const BANDS = { bass: [20, 250], mid: [250, 4000], treble: [4000, 16000] };
export const SPECTRUM_BANDS = 32;
export const SPECTRUM_MIN_HZ = 20;
export const SPECTRUM_MAX_HZ = 20000;
export const FLOOR_DB = -60;
export const SILENCE_DB = -70;
const EPS = 1e-12;
const ONSET_MIN_DB = 3;
const ONSET_SD = 1.5;
const ONSET_HISTORY_S = 0.5;
const ONSET_REFRACTORY_S = 0.12;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const dB = (power) => 10 * Math.log10(power + EPS);
/** The fixed scale every stored level uses: 0 dBFS → 1, −60 dBFS or quieter → 0. */
export const fixedScale = (db) => clamp01((db - FLOOR_DB) / -FLOOR_DB);

/** Raw magnitude → scaled magnitude factors for each bin (the window's coherent gain is (N − 1) / 2). */
export function scaleFactors(fftSize) {
  const bins = fftSize / 2 + 1;
  const f = new Float32Array(bins).fill(4 / (fftSize - 1));
  f[0] = 2 / (fftSize - 1);
  f[bins - 1] = 2 / (fftSize - 1);
  return f;
}

/** Bin indices whose centre frequency lies in [lo, hi). */
function binsIn(lo, hi, binHz, bins) {
  const out = [];
  for (let k = 0; k < bins; k++) {
    const f = k * binHz;
    if (f >= lo && f < hi) out.push(k);
  }
  return out;
}

/** The 32 log-spaced bands, each as a list of bins (an empty band uses the bin nearest its centre). */
export function spectrumBands(sampleRate, fftSize) {
  const bins = fftSize / 2 + 1;
  const binHz = sampleRate / fftSize;
  const top = Math.min(SPECTRUM_MAX_HZ, sampleRate / 2);
  const edges = Array.from({ length: SPECTRUM_BANDS + 1 }, (_, i) => SPECTRUM_MIN_HZ * (top / SPECTRUM_MIN_HZ) ** (i / SPECTRUM_BANDS));
  return Array.from({ length: SPECTRUM_BANDS }, (_, i) => {
    const list = binsIn(edges[i], edges[i + 1], binHz, bins);
    if (list.length) return list;
    const centre = Math.sqrt(edges[i] * edges[i + 1]);
    return [Math.min(bins - 1, Math.round(centre / binHz))];
  });
}

/**
 * @param {{ sampleRate: number, fftSize: number, hopSize: number }} config
 * @returns {((raw: Float32Array, timestamp: number) => FeatureFrame) & { reset(): void }}
 */
export function createFeatureExtractor({ sampleRate, fftSize, hopSize }) {
  const bins = fftSize / 2 + 1;
  const binHz = sampleRate / fftSize;
  const scale = scaleFactors(fftSize);
  const bandBins = Object.fromEntries(Object.entries(BANDS).map(([k, [lo, hi]]) => [k, binsIn(lo, hi, binHz, bins)]));
  const audible = binsIn(SPECTRUM_MIN_HZ, Infinity, binHz, bins);
  const spectrum = spectrumBands(sampleRate, fftSize);
  const historyLen = Math.max(1, Math.round((ONSET_HISTORY_S * sampleRate) / hopSize));
  const refractory = Math.ceil((ONSET_REFRACTORY_S * sampleRate) / hopSize);
  const power = new Float64Array(bins);
  const mag = new Float64Array(bins);

  // Starts at the level of silence, so a sound in the very first frame counts as a rise.
  const SILENT_DB = dB(0);
  let prevBassDb = SILENT_DB;
  let history = [];
  let frameIndex = 0;
  let lastOnset = -Infinity;

  const sumPower = (list) => {
    let s = 0;
    for (const k of list) s += power[k];
    return s;
  };

  function extract(raw, timestamp) {
    if (!raw || raw.length !== bins) throw new Error(`expected ${bins} magnitudes, got ${raw?.length}`);
    for (let k = 0; k < bins; k++) {
      const m = raw[k] * scale[k];
      mag[k] = m;
      power[k] = m * m;
    }
    const bassDb = dB(sumPower(bandBins.bass));
    const totalDb = dB(sumPower(audible));

    let centroid = 0;
    if (totalDb >= SILENCE_DB) {
      let num = 0;
      let den = 0;
      for (const k of audible) {
        num += k * binHz * mag[k];
        den += mag[k];
      }
      centroid = den > 0 ? num / den : 0;
    }

    // Bass onset: a rise in the bass level well above its recent rises (adaptive spectral flux).
    const flux = Math.max(0, bassDb - prevBassDb);
    let mean = 0;
    let sd = 0;
    if (history.length) {
      mean = history.reduce((a, b) => a + b, 0) / history.length;
      sd = Math.sqrt(history.reduce((a, b) => a + (b - mean) ** 2, 0) / history.length);
    }
    const onset = flux > ONSET_MIN_DB && flux > mean + ONSET_SD * sd && frameIndex - lastOnset >= refractory;
    if (onset) lastOnset = frameIndex;
    history.push(flux);
    if (history.length > historyLen) history.shift();
    prevBassDb = bassDb;
    frameIndex++;

    return {
      timestamp,
      spectrum: spectrum.map((list) => fixedScale(dB(sumPower(list)))),
      bass: fixedScale(bassDb),
      mid: fixedScale(dB(sumPower(bandBins.mid))),
      treble: bandBins.treble.length ? fixedScale(dB(sumPower(bandBins.treble))) : 0,
      power: fixedScale(totalDb),
      centroid,
      onset,
    };
  }

  extract.reset = () => {
    prevBassDb = SILENT_DB;
    history = [];
    frameIndex = 0;
    lastOnset = -Infinity;
  };
  return extract;
}
