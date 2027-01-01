// From sound to three numbers: how the Kaleidoscope and the sound versions (visualizations/soundVersion/) follow music
// (specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md §4, specs/010-studio-library-wiki/data-model.md §4).
// Pure. It is sensitive on purpose: soft sounds count, and each note or syllable shows. Without a sound everything is 0.
// The rules (which sounds count, the noise gate, attack and release) are those of the fluid and the dunes (levels.js),
// with a lower gate and a quicker release.
import { createLevels } from "./levels.js";
import { SOUND_GATE_DB } from "./features.js";

/** The buttons under the picture. */
export const SOUND_ACTIONS = [
  { id: "mic", label: "Microphone", title: "Listen to the microphone (M)", key: "m" },
  { id: "stop", label: "Stop", title: "Stop listening (S)", key: "s" },
  { id: "download", label: "Download data", title: "Save the analysed sound as JSON (D)", key: "d" },
];
/** The action of a key event, or undefined. */
export const actionForKey = (ev) =>
  ev?.type === "key" ? SOUND_ACTIONS.find((a) => a.key === String(ev.key ?? "").toLowerCase())?.id : undefined;

/** On top of the levels' own smoothing, so the picture moves rather than flickers (seconds). */
const EASE_S = 0.04;
const EASE = 1 - Math.exp(-1 / 60 / EASE_S);
const STILL = 1e-4;
/** A quieter gate (dBFS) and a quicker release than the fluid and the dunes use. */
const NOISE_GATE_DB = -52;
const SMOOTHING = 0.3;
/** Under 1: middling levels, which most sounds have, count for more. 0 stays 0 and 1 stays 1. */
const CURVE = 0.65;
/**
 * Sensitivity (1 to 3) bends the curve further, and up to 2 it also lowers both gates by this much (dB). The noise gate
 * must stay over −57 dBFS: 3 dB below it (levels.js) a range without any sound would count as more than 0.
 */
const SOFTER_SOUND_DB = 10;
const SOFTER_NOISE_DB = 4;
const softer = (sensitivity) => Math.min(1, sensitivity - 1);
/** The sound detector's gate for a sensitivity: without it, a sound under −45 dBFS never gets here. */
export const soundGateFor = (sensitivity) => SOUND_GATE_DB - SOFTER_SOUND_DB * softer(sensitivity);
/** The most any value reaches: a full level at the strongest setting. */
export const MAX_LEVEL = 3;

/** A bright sound starts when its range rises this far (on the fixed scale: 6 dB) over where it lay. */
const PING_RISE = 0.1;
const PING_EVERY = 15; // steps between two: at most four a second
const PING_FOLLOW_UP = 1 - Math.exp(-1 / 60 / 0.5);
const PING_FOLLOW_DOWN = 1 - Math.exp(-1 / 60 / 0.05);

export function createSoundDrive() {
  const levels = createLevels();
  let bass;
  let mid;
  let treble;
  let lull; // where the bright range lay
  let sincePing;

  function start() {
    bass = mid = treble = lull = 0;
    sincePing = PING_EVERY;
  }
  start();

  const ease = (from, to) => {
    const v = from + (to - from) * EASE;
    return to === 0 && v < STILL ? 0 : v;
  };

  /** A bright sound starting, in a range that may never be silent: a cymbal over a hiss counts, the hiss does not. */
  function bright(level) {
    const risen = level - lull;
    lull += risen * (risen > 0 ? PING_FOLLOW_UP : PING_FOLLOW_DOWN);
    sincePing++;
    if (risen < PING_RISE || sincePing < PING_EVERY) return false;
    sincePing = 0;
    lull = level;
    return true;
  }

  return {
    /**
     * One step: the frames due (possibly none) and the sound settings.
     * @returns {{ bass: number, mid: number, treble: number, beat: number, ping: number }} each from 0 to MAX_LEVEL: three
     *   levels, and how strong the low sound (`beat`) or the bright one (`ping`) is that starts in this step, otherwise 0.
     *   The levels are smoothed, so at that moment they have only begun to rise.
     */
    step(frames, { bass: low = 1, mid: middle = 1, treble: high = 1, sensitivity = 1 } = {}) {
      const { idle, gateOpen, held, env } = levels.step(frames ?? [], { noiseGate: NOISE_GATE_DB - SOFTER_NOISE_DB * softer(sensitivity), smoothing: SMOOTHING });
      const strong = (level, strength) => (idle ? 0 : Math.min(MAX_LEVEL, Math.pow(level, CURVE / sensitivity) * strength));
      const heard = gateOpen ? (held.above ?? held) : null;
      bass = ease(bass, strong(env.bass, low));
      mid = ease(mid, strong(env.mid, middle));
      treble = ease(treble, strong(env.treble, high));
      const beat = heard && frames.some((f) => f.onset && f.soundActive !== false);
      const ping = bright(heard?.treble ?? 0);
      return { bass, mid, treble, beat: beat ? strong(heard.bass, low) : 0, ping: ping ? strong(heard.treble, high) : 0 };
    },
    reset() {
      levels.reset();
      start();
    },
    /** The current smoothed levels (for the Microphone panel). */
    get levels() {
      return levels.levels;
    },
  };
}
