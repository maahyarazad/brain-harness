// Feature extraction from one spectrum (specs/006-sync-audio-visual/contracts/feature-dataset.md).
// The server's fft.c sends raw FFT magnitudes (symmetric Hann window; N comes with the handshake). They are scaled here
// so that a full-scale sine at a bin centre reads 1.0, then turned into the levels the dataset stores (as measured) and
// those the pictures use (`above`: without the room's background). Pure apart from what it remembers of earlier frames:
// no DOM, no clock, no randomness.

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

// ---- which sounds count (specs/009-sound-kaleidoscope-downloads/contracts/sound-detection.md) ----
// Everything that stands out from the room's own steady noise: music, singing, speech, claps. The background is learned
// for each range of sound by itself, so rumble cannot hide a voice, nor a loud sound pass for background because it goes
// on without a gap. While nothing counts, the background follows the mean; while something does, it waits. A range whose
// bins have hardly changed for ten seconds is background (a fan that was switched on). The bins tell: under a chord
// that changes, or a beat, the whole range can stay as loud as before.
/** Ranges of sound, evenly spaced on a log scale. */
export const SOUND_GROUPS = 14;
const GROUPS_MIN_HZ = 40;
const GROUPS_MAX_HZ = 11025;
/** The softest sound that counts (dBFS above the background), unless a visualization sets its own (`soundGate` below). */
export const SOUND_GATE_DB = -45;
const OVER_BACKGROUND_DB = 9;
const SOUND_OPEN_FRAMES = 3;
const SOUND_HOLD_FRAMES = 15;
const LEARN_FRAMES = 22;
/** Under this the microphone sends no sound at all yet, which says nothing about the room. */
const DIGITAL_SILENCE_DB = -100;
const STEADY_S = 10;
/** A range is steady while its bins and the two beside it swing less than this (dB, the mean of them). Noise swings by 5 to
 * 8, music by more. */
const STEADY_DB = 8;
const STEADY_CHECKS_PER_S = 4;
// How fast the background follows (seconds).
const FALL_S = 0.5; // while something sounds: the first gap shows how quiet the room is
const DRIFT_S = 3; // while nothing does; up and down alike, so it is the mean of the noise
const ABSORB_S = 1;
const SMOOTH_S = 0.1;
/** The levels above the background lose this many times the background. Noise swings: once would leave most of it. */
const TAKE_OFF = 4;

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

/** The ranges the detector looks at, each as [first bin, bin after its last]. Bin 0 is in none of them. */
export function soundGroups(sampleRate, fftSize) {
  const bins = fftSize / 2 + 1;
  const binHz = sampleRate / fftSize;
  const top = Math.min(GROUPS_MAX_HZ, sampleRate / 2);
  const groups = [];
  let from = 1;
  for (let g = 1; g <= SOUND_GROUPS && from < bins; g++) {
    const end = Math.round((GROUPS_MIN_HZ * (top / GROUPS_MIN_HZ) ** (g / SOUND_GROUPS)) / binHz);
    const to = Math.min(bins, Math.max(from + 1, end));
    groups.push([from, to]);
    from = to;
  }
  return groups;
}

/** Says of each level (dB) whether it is a sudden rise: over 3 dB, and well above the rises of the last half second. */
function createRise(historyLen, startDb) {
  let prev = startDb;
  let history = [];
  return {
    step(db) {
      const flux = Math.max(0, db - prev);
      let mean = 0;
      let sd = 0;
      if (history.length) {
        mean = history.reduce((a, b) => a + b, 0) / history.length;
        sd = Math.sqrt(history.reduce((a, b) => a + (b - mean) ** 2, 0) / history.length);
      }
      history.push(flux);
      if (history.length > historyLen) history.shift();
      prev = db;
      return flux > ONSET_MIN_DB && flux > mean + ONSET_SD * sd;
    },
    reset() {
      prev = startDb;
      history = [];
    },
  };
}

/**
 * Finds the sounds that stand out from the background. `step(power)` takes the power of every bin and returns whether a
 * sound counts, its level (dB) and, for each range, the part of its power that is not background: `share[g]`, 0 to 1.
 */
function createSoundDetector(groups, fps, soundGate) {
  const n = groups.length;
  const bins = groups[n - 1][1];
  const follow = (seconds) => 1 - Math.exp(-1 / (seconds * fps));
  const fall = follow(FALL_S);
  const drift = follow(DRIFT_S);
  const absorb = follow(ABSORB_S);
  const smoothing = follow(SMOOTH_S);
  const over = 10 ** (OVER_BACKGROUND_DB / 10);
  const checkEvery = Math.max(1, Math.round(fps / STEADY_CHECKS_PER_S));
  const checks = STEADY_S * STEADY_CHECKS_PER_S;
  const now = new Float64Array(n);
  const background = new Float64Array(n);
  const share = new Float64Array(n);
  const smooth = new Float64Array(bins);
  // The lowest and highest smoothed level (dB) of each bin: since the last check, between the checks before it, and the
  // extremes of those.
  const low = new Float64Array(bins);
  const high = new Float64Array(bins);
  const lows = new Float64Array(bins * checks);
  const highs = new Float64Array(bins * checks);
  const lowest = new Float64Array(bins);
  const highest = new Float64Array(bins);
  const swing = new Float64Array(bins); // of the last ten seconds, this frame included
  let learned; // frames
  let frame;
  let checked;
  let run;
  let hold;
  let active;

  function reset() {
    learned = 0;
    frame = 0;
    checked = 0;
    run = 0;
    hold = 0;
    active = false;
    background.fill(0);
    share.fill(0);
    smooth.fill(0);
    low.fill(Infinity);
    high.fill(-Infinity);
  }
  reset();

  /** Keeps the extremes since the last check, and forgets what is more than ten seconds old. */
  function check() {
    const slot = checked++ % checks;
    for (let k = 1; k < bins; k++) {
      lows[k * checks + slot] = low[k];
      highs[k * checks + slot] = high[k];
      low[k] = Infinity;
      high[k] = -Infinity;
      if (checked < checks) continue;
      lowest[k] = Infinity;
      highest[k] = -Infinity;
      for (let i = k * checks; i < (k + 1) * checks; i++) {
        lowest[k] = Math.min(lowest[k], lows[i]);
        highest[k] = Math.max(highest[k], highs[i]);
      }
    }
  }

  function followBins(power) {
    for (let k = 1; k < bins; k++) {
      smooth[k] += (power[k] - smooth[k]) * smoothing;
      const db = dB(smooth[k]);
      if (db < low[k]) low[k] = db;
      if (db > high[k]) high[k] = db;
      swing[k] = Math.max(highest[k], high[k]) - Math.min(lowest[k], low[k]);
    }
  }

  /** Whether a range has been steady for ten seconds. The bins beside it count too, or chance would decide for one bin. */
  function isSteady([from, to]) {
    if (checked < checks) return false;
    const first = Math.max(1, from - 1);
    const end = Math.min(bins, to + 1);
    let sum = 0;
    for (let k = first; k < end; k++) sum += swing[k];
    return sum < STEADY_DB * (end - first);
  }

  const smoothPower = ([from, to]) => {
    let sum = 0;
    for (let k = from; k < to; k++) sum += smooth[k];
    return sum;
  };

  function step(power) {
    let total = 0;
    for (let g = 0; g < n; g++) {
      let sum = 0;
      for (let k = groups[g][0]; k < groups[g][1]; k++) sum += power[k];
      now[g] = sum;
      total += sum;
    }
    const silent = dB(total) <= DIGITAL_SILENCE_DB;
    if (!silent && learned < LEARN_FRAMES) {
      learned++;
      for (let g = 0; g < n; g++) background[g] += (now[g] - background[g]) / learned;
      for (let k = 1; k < bins; k++) smooth[k] += (power[k] - smooth[k]) / learned;
      return { active: false, level: dB(0), share };
    }

    let above = 0;
    for (let g = 0; g < n; g++) {
      if (!silent && now[g] > background[g] * over) above += now[g] - background[g];
      share[g] = !silent && now[g] > TAKE_OFF * background[g] ? 1 - (TAKE_OFF * background[g]) / now[g] : 0;
    }
    const level = dB(above);
    const loud = above > 0 && level >= soundGate();
    if (loud) {
      hold = SOUND_HOLD_FRAMES;
      if (++run >= SOUND_OPEN_FRAMES) active = true;
    } else {
      run = 0;
      if (active && --hold <= 0) active = false;
    }
    if (silent) return { active, level, share };

    followBins(power);
    const quiet = !active && !loud;
    for (let g = 0; g < n; g++) {
      if (now[g] < background[g]) background[g] += (now[g] - background[g]) * (quiet ? drift : fall);
      else if (isSteady(groups[g])) background[g] += (smoothPower(groups[g]) - background[g]) * absorb;
      else if (quiet) background[g] += (now[g] - background[g]) * drift;
    }
    if (++frame % checkEvery === 0) check();
    return { active, level, share };
  }

  return { step, reset };
}

/**
 * @param {{ sampleRate: number, fftSize: number, hopSize: number, soundGate?: () => number }} config `soundGate`: the
 *   softest sound that counts, in dBFS, asked at every frame. The detector's other rules do not depend on it
 * @returns {((raw: Float32Array, timestamp: number) => FeatureFrame) & { reset(): void }}
 */
export function createFeatureExtractor({ sampleRate, fftSize, hopSize, soundGate = () => SOUND_GATE_DB }) {
  const bins = fftSize / 2 + 1;
  const binHz = sampleRate / fftSize;
  const fps = sampleRate / hopSize;
  const scale = scaleFactors(fftSize);
  const bandBins = Object.fromEntries(Object.entries(BANDS).map(([k, [lo, hi]]) => [k, binsIn(lo, hi, binHz, bins)]));
  const audible = binsIn(SPECTRUM_MIN_HZ, Infinity, binHz, bins);
  const spectrum = spectrumBands(sampleRate, fftSize);
  const groups = soundGroups(sampleRate, fftSize);
  const historyLen = Math.max(1, Math.round(ONSET_HISTORY_S * fps));
  const refractory = Math.ceil(ONSET_REFRACTORY_S * fps);
  const power = new Float64Array(bins);
  const mag = new Float64Array(bins);
  const powerAbove = new Float64Array(bins);
  const magAbove = new Float64Array(bins);

  // Starts at the level of silence, so a sound in the very first frame counts as a rise.
  const bassRise = createRise(historyLen, dB(0));
  const soundRise = createRise(historyLen, FLOOR_DB);
  const detector = createSoundDetector(groups, fps, soundGate);
  let frameIndex;
  let lastOnset;
  let lastSoundOnset;
  let pendingSoundOnset;

  function start() {
    frameIndex = 0;
    lastOnset = -Infinity;
    lastSoundOnset = -Infinity;
    pendingSoundOnset = 0;
  }
  start();

  const sum = (of, list) => {
    let s = 0;
    for (const k of list) s += of[k];
    return s;
  };

  /** The levels on the fixed scale, and the centroid in Hz, of one set of powers and magnitudes. */
  function levelsOf(p, m) {
    const totalDb = dB(sum(p, audible));
    let centroid = 0;
    if (totalDb >= SILENCE_DB) {
      let num = 0;
      let den = 0;
      for (const k of audible) {
        num += k * binHz * m[k];
        den += m[k];
      }
      centroid = den > 0 ? num / den : 0;
    }
    return {
      spectrum: spectrum.map((list) => fixedScale(dB(sum(p, list)))),
      bass: fixedScale(dB(sum(p, bandBins.bass))),
      mid: fixedScale(dB(sum(p, bandBins.mid))),
      treble: bandBins.treble.length ? fixedScale(dB(sum(p, bandBins.treble))) : 0,
      power: fixedScale(totalDb),
      centroid,
    };
  }

  function extract(raw, timestamp) {
    if (!raw || raw.length !== bins) throw new Error(`expected ${bins} magnitudes, got ${raw?.length}`);
    for (let k = 0; k < bins; k++) {
      const m = raw[k] * scale[k];
      mag[k] = m;
      power[k] = m * m;
    }
    const measured = levelsOf(power, mag);
    const onset = bassRise.step(dB(sum(power, bandBins.bass))) && frameIndex - lastOnset >= refractory;
    if (onset) lastOnset = frameIndex;

    const { active: soundActive, level, share } = detector.step(power);
    groups.forEach(([from, to], g) => {
      const gain = Math.sqrt(share[g]);
      for (let k = from; k < to; k++) {
        powerAbove[k] = power[k] * share[g];
        magAbove[k] = mag[k] * gain;
      }
    });
    // A rise is remembered for a few frames: the sound counts only from its third frame on, and its start must not be
    // lost to that wait.
    if (soundRise.step(Math.max(FLOOR_DB, level)) && frameIndex - lastSoundOnset >= refractory) pendingSoundOnset = SOUND_OPEN_FRAMES + 1;
    const soundOnset = soundActive && pendingSoundOnset > 0;
    if (soundOnset) {
      lastSoundOnset = frameIndex;
      pendingSoundOnset = 0;
    } else if (pendingSoundOnset > 0) pendingSoundOnset--;
    frameIndex++;

    return { timestamp, ...measured, onset, sound: fixedScale(level), soundActive, soundOnset, above: levelsOf(powerAbove, magAbove) };
  }

  extract.reset = () => {
    start();
    bassRise.reset();
    soundRise.reset();
    detector.reset();
  };
  return extract;
}
