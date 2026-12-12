// The level rules both Sync Audio Visual visualizations share (specs/006-sync-audio-visual/contracts/audio-client.md
// § levels.js, contracts/audio-fluid-module.md §5, research R27): the voice-only rule, the noise gate with
// hysteresis, auto or fixed sensitivity, attack and release, and the hold. Taken out of audioFluid/mapping.js on
// 2026-12-12, unchanged, so the fluid and the dunes follow the voice the same way. Pure: no clock, no randomness.

const DT = 1 / 60;
/** Below this smoothed level (after scaling) a visualization counts as still. */
export const GATE = 0.02;
/** The noise gate's default: below −45 dBFS of total power the sound counts as quiet (a room, a pause). */
export const DEFAULT_NOISE_GATE_DB = -45;
const GATE_HYSTERESIS = 0.05; // 3 dB on the fixed scale: the gate closes a little below where it opens
/** Without a new frame for this many steps (a quarter of a second), the last levels are no longer held. */
export const HOLD_STEPS = 15;
const ATTACK_S = 0.03;
const RELEASE_BASE_S = 0.03;
const RELEASE_PER_SMOOTHING_S = 0.6;
// Sensitivity "auto": the 30 dB below a running peak span 0..1, so a quiet and a loud recording move the picture
// alike. It never reaches below the noise gate, and needs at least 15 dB above its bottom before anything counts
// as "full", so quiet sound and room noise are never stretched to full strength. The peak falls 30 dB in 10 s.
const AUTO_RANGE = 0.5;
const AUTO_MIN_SPAN = 0.25;
const AUTO_DECAY = AUTO_RANGE / (10 / DT);
const FIXED_GAIN = { low: 0.6, medium: 1, high: 1.8 };
const LEVELS = ["bass", "mid", "treble", "power"];

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** dBFS → the fixed 0..1 scale the feature frames use (−60 dBFS → 0, 0 dBFS → 1). */
export const fixedScale = (db) => clamp01((db + 60) / 60);

/** Palette position for a spectral centroid: 100 Hz → 0, 8 kHz → 1, on a log scale. */
export function centroidPosition(hz) {
  if (!(hz > 0)) return 0;
  return clamp01(Math.log2(hz / 100) / Math.log2(80));
}

/**
 * Per visualization instance. `step(frames, values)` takes the feature frames due this step (possibly none: the
 * last frame is held for 15 steps) and the knob values (`noiseGate` in dBFS, `sensitivity`, `smoothing`), and
 * returns `{ idle, gateOpen, voiced, onset, held, env }`:
 *   - `idle`: nothing was held and every envelope was already still, so nothing was updated this step
 *   - `gateOpen`: voice above the noise gate; `voiced`: the held frame is voice (frames without the field count)
 *   - `onset`: a syllable started this step (`voiceOnset`, or `onset` for frames without voice detection)
 *   - `held`: the frame the levels come from, or null
 *   - `env`: the smoothed, sensitivity-adjusted levels `{ bass, mid, treble, power }` (0..1) and `colour`, the
 *     smoothed palette position of the centroid (a copy: later steps do not change it)
 */
export function createLevels() {
  let env;
  let peaks;
  let held;
  let sinceFrame;
  let gateOpen;

  function reset() {
    env = { bass: 0, mid: 0, treble: 0, power: 0, colour: 0 };
    peaks = { bass: 0, mid: 0, treble: 0, power: 0 };
    held = null;
    sinceFrame = 0;
    gateOpen = false;
  }
  reset();

  /** A level on the fixed scale → 0..1. Anything under the noise gate is 0. */
  function normalise(key, level, sensitivity, gate) {
    if (sensitivity === "auto") {
      peaks[key] = Math.max(level, peaks[key] - AUTO_DECAY);
      if (level < gate) return 0;
      const lo = Math.max(peaks[key] - AUTO_RANGE, gate);
      const hi = Math.max(peaks[key], lo + AUTO_MIN_SPAN);
      return clamp01((level - lo) / (hi - lo));
    }
    if (level < gate) return 0;
    return clamp01(level * (FIXED_GAIN[sensitivity] ?? 1));
  }

  function smooth(current, target, smoothing) {
    const tau = target > current ? ATTACK_S : RELEASE_BASE_S + clamp01(smoothing) * RELEASE_PER_SMOOTHING_S;
    return current + (target - current) * (1 - Math.exp(-DT / tau));
  }

  function step(frames, values = {}) {
    if (frames.length) {
      held = frames[frames.length - 1];
      sinceFrame = 0;
    } else if (++sinceFrame > HOLD_STEPS) {
      held = null; // no sound data for a while (paused, stopped): do not keep moving on old levels
    }
    if (!held && env.bass < GATE && env.mid < GATE && env.treble < GATE) {
      return { idle: true, gateOpen: false, voiced: false, onset: false, held: null, env: { ...env } };
    }
    const level = (key) => (held ? held[key] ?? 0 : 0);
    // The noise gate: while the total level is under it, everything counts as silence, so the picture settles.
    // It opens at the gate and closes 3 dB below it, so a level hovering there does not flicker.
    // Voice only: a frame from the feature extractor says whether it is voice (`voiceActive`); anything else
    // counts as quiet. (Generated demo frames have no such field and count as voice.)
    const gate = fixedScale(values.noiseGate ?? DEFAULT_NOISE_GATE_DB);
    const voiced = Boolean(held) && held.voiceActive !== false;
    gateOpen = voiced && (gateOpen ? level("power") >= gate - GATE_HYSTERESIS : level("power") >= gate);
    // A syllable starting (voiceOnset), or a bass onset for frames without voice detection.
    const onset = gateOpen && frames.some((f) => (f.voiceOnset ?? f.onset) && f.voiceActive !== false);
    const sensitivity = values.sensitivity ?? "auto";
    const smoothing = values.smoothing ?? 0.5;
    for (const key of LEVELS) env[key] = smooth(env[key], gateOpen ? normalise(key, level(key), sensitivity, gate - GATE_HYSTERESIS) : 0, smoothing);
    if (held) env.colour = smooth(env.colour, centroidPosition(held.centroid), smoothing);
    return { idle: false, gateOpen, voiced, onset, held, env: { ...env } };
  }

  return {
    step,
    reset,
    /** The current smoothed levels (for the readouts). */
    get levels() {
      return { bass: env.bass, mid: env.mid, treble: env.treble, power: env.power };
    },
  };
}
