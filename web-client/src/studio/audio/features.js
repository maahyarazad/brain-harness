// Feature extraction from one spectrum (specs/006-sync-audio-visual/contracts/feature-dataset.md).
// The server's fft.c sends raw FFT magnitudes (symmetric Hann window; N comes with the handshake). They are scaled here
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

// ---- voice detection ----
// The visualization reacts to voice only. A frame counts as voice-like when, in the voice range (80 Hz to 4 kHz):
//   - the level is over −45 dBFS and at least 9 dB above the noise floor: the quietest level of the last 2 s
//     (steady room noise, fans and hum set the floor, so they never count; speech always has quieter gaps
//     between words within 2 s, so a voice stands out). Digital silence (the microphone's first frames) is left
//     out of the floor, and nothing counts until a quarter of a second of real sound has set it;
//   - most of the energy is in the voice range (hum below and hiss above do not count);
//   - the spectrum is not flat (broadband noise and hiss are flat; a voice has formants and harmonics).
// Voice starts after 4 voice-like frames in a row (about 46 ms, so claps and taps do not count) and lasts until
// 15 frames in a row (about 170 ms) are not, so speech is not chopped between words.
export const VOICE_BAND = [80, 4000];
/** The softest voice that counts (dBFS), unless a visualization sets another gate for itself (`voiceGate` below). */
export const VOICE_GATE_DB = -45;
const VOICE_ABOVE_FLOOR_DB = 9;
const VOICE_MIN_RATIO = 0.5;
const VOICE_MAX_FLATNESS = 0.4;
const VOICE_OPEN_FRAMES = 4;
const VOICE_HOLD_FRAMES = 15;
const FLOOR_WINDOW_S = 2;
const FLOOR_MIN_FRAMES = 20;
const DIGITAL_SILENCE_DB = -100;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const SILENT_DB_INIT = 10 * Math.log10(1e-12);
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
 * @param {{ sampleRate: number, fftSize: number, hopSize: number, voiceGate?: () => number }} config `voiceGate`: the
 *   softest voice that counts, in dBFS, asked at every frame. The detector's other rules do not depend on it
 * @returns {((raw: Float32Array, timestamp: number) => FeatureFrame) & { reset(): void }}
 */
export function createFeatureExtractor({ sampleRate, fftSize, hopSize, voiceGate = () => VOICE_GATE_DB }) {
  const bins = fftSize / 2 + 1;
  const binHz = sampleRate / fftSize;
  const scale = scaleFactors(fftSize);
  const bandBins = Object.fromEntries(Object.entries(BANDS).map(([k, [lo, hi]]) => [k, binsIn(lo, hi, binHz, bins)]));
  const audible = binsIn(SPECTRUM_MIN_HZ, Infinity, binHz, bins);
  const voiceBins = binsIn(VOICE_BAND[0], VOICE_BAND[1], binHz, bins);
  const floorWindow = Math.max(FLOOR_MIN_FRAMES, Math.round((FLOOR_WINDOW_S * sampleRate) / hopSize));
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
  let floorHistory = []; // voice-range levels (dB) of the last 2 s, digital silence left out
  let voiceRun = 0;
  let voiceHold = 0;
  let voiceActive = false;
  let prevVoiceDb = SILENT_DB_INIT;
  let voiceHistory = [];
  let lastVoiceOnset = -Infinity;
  let pendingVoiceOnset = 0;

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

    // Voice detection (see the constants above).
    const voiceP = sumPower(voiceBins);
    const voiceDb = dB(voiceP);
    const totalP = sumPower(audible);
    let logSum = 0;
    let powSum = 0;
    for (const k of voiceBins) {
      logSum += Math.log(power[k] + 1e-20);
      powSum += power[k];
    }
    const arith = powSum / voiceBins.length;
    const flatness = arith > 0 ? Math.exp(logSum / voiceBins.length) / arith : 1; // geometric / arithmetic mean
    const floorDb = floorHistory.length >= FLOOR_MIN_FRAMES ? Math.min(...floorHistory) : null;
    const voiceLike =
      floorDb !== null &&
      voiceDb >= voiceGate() &&
      voiceDb >= floorDb + VOICE_ABOVE_FLOOR_DB &&
      totalP > 0 &&
      voiceP / totalP >= VOICE_MIN_RATIO &&
      flatness <= VOICE_MAX_FLATNESS;
    if (voiceDb > DIGITAL_SILENCE_DB) {
      floorHistory.push(voiceDb);
      if (floorHistory.length > floorWindow) floorHistory.shift();
    }
    if (voiceLike) {
      voiceRun++;
      voiceHold = VOICE_HOLD_FRAMES;
      if (voiceRun >= VOICE_OPEN_FRAMES) voiceActive = true;
    } else {
      voiceRun = 0;
      if (voiceActive && --voiceHold <= 0) voiceActive = false;
    }
    // A voice onset (a syllable starting): the same adaptive rule as the bass onset, on the voice range.
    const vFlux = Math.max(0, voiceDb - prevVoiceDb);
    let vMean = 0;
    let vSd = 0;
    if (voiceHistory.length) {
      vMean = voiceHistory.reduce((a, b) => a + b, 0) / voiceHistory.length;
      vSd = Math.sqrt(voiceHistory.reduce((a, b) => a + (b - vMean) ** 2, 0) / voiceHistory.length);
    }
    // A rise is remembered for a few frames: the voice only counts as voice 4 frames after it starts, and its
    // first syllable's rise must not be lost to that wait.
    if (vFlux > ONSET_MIN_DB && vFlux > vMean + ONSET_SD * vSd && frameIndex - 1 - lastVoiceOnset >= refractory) {
      pendingVoiceOnset = VOICE_OPEN_FRAMES + 1;
    }
    const voiceOnset = voiceActive && pendingVoiceOnset > 0;
    if (voiceOnset) {
      lastVoiceOnset = frameIndex - 1;
      pendingVoiceOnset = 0;
    } else if (pendingVoiceOnset > 0) pendingVoiceOnset--;
    voiceHistory.push(vFlux);
    if (voiceHistory.length > historyLen) voiceHistory.shift();
    prevVoiceDb = voiceDb;

    return {
      timestamp,
      spectrum: spectrum.map((list) => fixedScale(dB(sumPower(list)))),
      bass: fixedScale(bassDb),
      mid: fixedScale(dB(sumPower(bandBins.mid))),
      treble: bandBins.treble.length ? fixedScale(dB(sumPower(bandBins.treble))) : 0,
      power: fixedScale(totalDb),
      centroid,
      onset,
      voice: fixedScale(voiceDb),
      voiceActive,
      voiceOnset,
    };
  }

  extract.reset = () => {
    floorHistory = [];
    voiceRun = 0;
    voiceHold = 0;
    voiceActive = false;
    prevVoiceDb = SILENT_DB_INIT;
    voiceHistory = [];
    lastVoiceOnset = -Infinity;
    pendingVoiceOnset = 0;
    prevBassDb = SILENT_DB;
    history = [];
    frameIndex = 0;
    lastOnset = -Infinity;
  };
  return extract;
}
