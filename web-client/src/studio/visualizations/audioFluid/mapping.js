// Sound → fluid: turns feature frames into splats (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §5,
// research R13). Pure: randomness only from the `rng` passed in, no clock, no DOM. The same frames, settings
// and seed give the same splats.
//
//   bass   → large surges from the lower part of the picture on each onset (and a gentle lift while it holds)
//   mid    → one splat per step on a circle around the centre, pushed along it, so a swirl keeps turning
//   treble → small sparks at random places
//   centroid (how bright the sound is) → where on the palette new ink is taken
//   power  → how much ink each splat carries

export const MAX_SPLATS = 12;
const DT = 1 / 60;
const GATE = 0.02; // after scaling, a level under this makes no splats
/** The noise gate's default: below −45 dBFS of total power the sound counts as quiet (a room, a pause). */
export const DEFAULT_NOISE_GATE_DB = -45;
const GATE_HYSTERESIS = 0.05; // 3 dB on the fixed scale: the gate closes a little below where it opens
/** Without a new frame for this many steps (a quarter of a second), the last levels are no longer held. */
const HOLD_STEPS = 15;
const ATTACK_S = 0.03;
const RELEASE_BASE_S = 0.03;
const RELEASE_PER_SMOOTHING_S = 0.6;
// Sensitivity "auto": the 30 dB below a running peak span 0..1, so a quiet and a loud recording move the fluid
// alike. It never reaches below the noise gate, and needs at least 15 dB above its bottom before anything counts
// as "full", so quiet sound and room noise are never stretched to full strength. The peak falls 30 dB in 10 s.
const AUTO_RANGE = 0.5;
const AUTO_MIN_SPAN = 0.25;
const AUTO_DECAY = AUTO_RANGE / (10 / DT);
const FIXED_GAIN = { low: 0.6, medium: 1, high: 1.8 };
const LEVELS = ["bass", "mid", "treble", "power"];

// Per kind: how many, how big (× the Splat radius setting), how much ink (× the power gain), how hard a push.
export const SURGE = { count: 3, radiusScale: 1.8, gain: 3, push: 0.06 };
export const SUSTAIN = { threshold: 0.5, every: 4, radiusScale: 1.2, gain: 1, push: 0.012 };
export const ORBIT = { radius: 0.28, speed: 0.05, radiusScale: 0.8, gain: 0.5, push: 0.012 };
export const SPARK = { max: 4, radiusScale: 0.35, gain: 1, push: 0.004, pushJitter: 0.006 };
/** Palette offsets per kind in "brightness" colouring, so bass, mid and treble ink differ a little. */
const HUE_OFFSET = { bass: -0.15, mid: 0, treble: 0.15 };
/** Splash colours come from this part of the palette (as the fluid's), so none is near-black. */
const tOf = (t) => 0.25 + 0.7 * t;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** dBFS → the fixed 0..1 scale the feature frames use (−60 dBFS → 0, 0 dBFS → 1). */
const fixedScale = (db) => clamp01((db + 60) / 60);

/** Palette position for a spectral centroid: 100 Hz → 0, 8 kHz → 1, on a log scale. */
export function centroidPosition(hz) {
  if (!(hz > 0)) return 0;
  return clamp01(Math.log2(hz / 100) / Math.log2(80));
}

export function createMapping() {
  let env;
  let peaks;
  let orbit;
  let stepCount;
  let held;
  let sinceFrame;
  let gateOpen;
  let strokeN;

  function reset() {
    env = { bass: 0, mid: 0, treble: 0, power: 0, colour: 0 };
    peaks = { bass: 0, mid: 0, treble: 0, power: 0 };
    orbit = 0;
    stepCount = 0;
    held = null;
    sinceFrame = 0;
    gateOpen = false;
    strokeN = 0;
  }
  reset();

  /** A level on the fixed scale → 0..1 for the splats. Anything under the noise gate is 0. */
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

  /**
   * @param {object[]} frames feature frames due this step (possibly none: the last levels are held)
   * @param {object} values knob values
   * @param {() => number} rng
   * @param {{ strength?: number, colorAt: (t: number) => number[], strokeColor: (n: number, colorAt: Function) => number[] }} opts
   */
  function step(frames, values, rng, { strength = 1, colorAt, strokeColor }) {
    if (frames.length) {
      held = frames[frames.length - 1];
      sinceFrame = 0;
    } else if (++sinceFrame > HOLD_STEPS) {
      held = null; // no sound data for a while (paused, reconnecting): do not keep moving on old levels
    }
    if (!held && env.bass < GATE && env.mid < GATE && env.treble < GATE) return [];
    const level = (key) => (held ? held[key] ?? 0 : 0);
    // The noise gate: while the total level is under it, everything counts as silence, so the fluid settles and
    // empties. It opens at the gate and closes 3 dB below it, so a level hovering there does not flicker.
    // Voice only: a frame from the feature extractor says whether it is voice (`voiceActive`); anything else
    // counts as quiet. (Generated demo frames have no such field and count as voice.)
    const gate = fixedScale(values.noiseGate ?? DEFAULT_NOISE_GATE_DB);
    const voiced = Boolean(held) && held.voiceActive !== false;
    gateOpen = voiced && (gateOpen ? level("power") >= gate - GATE_HYSTERESIS : level("power") >= gate);
    // A surge on a syllable starting (voiceOnset), or on a bass onset for frames without voice detection.
    const onset = gateOpen && frames.some((f) => (f.voiceOnset ?? f.onset) && f.voiceActive !== false);
    const sensitivity = values.sensitivity ?? "auto";
    const smoothing = values.smoothing ?? 0.5;
    for (const key of LEVELS) env[key] = smooth(env[key], gateOpen ? normalise(key, level(key), sensitivity, gate - GATE_HYSTERESIS) : 0, smoothing);
    if (held) env.colour = smooth(env.colour, centroidPosition(held.centroid), smoothing);
    stepCount++;

    if (env.bass < GATE && env.mid < GATE && env.treble < GATE) return [];

    const bassPush = values.bassPush ?? 1;
    const midSwirl = values.midSwirl ?? 1;
    const trebleSparkle = values.trebleSparkle ?? 1;
    const gainBase = (0.4 + 1.6 * env.power) * strength;
    const cycle = values.colorFrom === "cycle";
    const colour = (kind) => (cycle ? strokeColor(strokeN++, colorAt) : colorAt(tOf(clamp01(env.colour + HUE_OFFSET[kind]))));
    const splats = [];

    if (onset && bassPush > 0 && env.bass >= GATE) {
      const ox = 0.3 + 0.4 * rng();
      const oy = 0.12 + 0.15 * rng();
      const c = colour("bass");
      const mag = SURGE.push * (0.3 + 0.7 * env.bass) * bassPush;
      for (let i = 0; i < SURGE.count; i++) {
        const a = Math.PI / 2 + (i - 1) * 0.7 + (rng() - 0.5) * 0.3;
        splats.push({ x: ox + 0.04 * Math.cos(a), y: oy + 0.04 * Math.sin(a), dx: Math.cos(a) * mag, dy: Math.sin(a) * mag, color: c, gain: gainBase * SURGE.gain, radiusScale: SURGE.radiusScale });
      }
    }

    if (bassPush > 0 && env.bass > SUSTAIN.threshold && stepCount % SUSTAIN.every === 0) {
      splats.push({ x: 0.5 + (rng() - 0.5) * 0.4, y: 0.1, dx: 0, dy: SUSTAIN.push * env.bass * bassPush, color: colour("bass"), gain: gainBase * SUSTAIN.gain, radiusScale: SUSTAIN.radiusScale });
    }

    if (midSwirl > 0 && env.mid >= GATE) {
      orbit += env.mid * midSwirl * ORBIT.speed;
      const cos = Math.cos(orbit);
      const sin = Math.sin(orbit);
      const push = ORBIT.push * env.mid * midSwirl;
      splats.push({ x: 0.5 + ORBIT.radius * cos, y: 0.5 + ORBIT.radius * sin, dx: -sin * push, dy: cos * push, color: colour("mid"), gain: gainBase * ORBIT.gain, radiusScale: ORBIT.radiusScale });
    }

    if (trebleSparkle > 0 && env.treble >= GATE) {
      const n = Math.min(Math.round(env.treble * env.treble * SPARK.max * trebleSparkle), MAX_SPLATS - splats.length);
      for (let i = 0; i < n; i++) {
        const x = 0.08 + 0.84 * rng();
        const y = 0.08 + 0.84 * rng();
        const a = rng() * 2 * Math.PI;
        const m = SPARK.push + SPARK.pushJitter * rng();
        splats.push({ x, y, dx: Math.cos(a) * m, dy: Math.sin(a) * m, color: colour("treble"), gain: gainBase * SPARK.gain, radiusScale: SPARK.radiusScale });
      }
    }

    return splats.length > MAX_SPLATS ? splats.slice(0, MAX_SPLATS) : splats;
  }

  return {
    step,
    reset,
    /** The smoothed, sensitivity-adjusted levels (for the readout and tests). */
    get levels() {
      return { bass: env.bass, mid: env.mid, treble: env.treble, power: env.power };
    },
  };
}
