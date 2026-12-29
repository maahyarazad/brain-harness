// From the voice to the kaleidoscope (specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md §4). Pure.
// It is sensitive on purpose (FR-015): soft speech counts and each syllable shows. Low sounds swell the centre, the middle of the voice shifts the pattern, and
// bright sounds add sparks. With nothing said every value is 0, so the picture is exactly the silent cycle. The
// voice rules (voice only, the noise gate, attack and release) are the ones the fluid and the dunes use, with a lower gate and a quicker release.
import { createLevels } from "../../audio/levels.js";

/** On top of the levels' own smoothing, so the picture moves rather than flickers (seconds). */
const EASE_S = 0.04;
const EASE = 1 - Math.exp(-1 / 60 / EASE_S);
const STILL = 1e-4;
/** A quieter gate (dBFS) and a quicker release than the other visualizations use. */
const LEVEL_SETTINGS = { noiseGate: -52, smoothing: 0.3 };
/** Under 1: middling levels, which most speech has, count for more. 0 stays 0 and 1 stays 1. */
const CURVE = 0.65;
/** The most any value reaches: a full level at the strongest setting. */
export const MAX_VOICE = 3;

export function createKaleidoscopeMapping() {
  const levels = createLevels();
  let out = { swell: 0, shift: 0, sparkle: 0 };

  const ease = (from, to) => {
    const v = from + (to - from) * EASE;
    return to === 0 && v < STILL ? 0 : v;
  };

  const strong = (level, strength) => Math.min(MAX_VOICE, Math.pow(level, CURVE) * strength);

  return {
    /** One step: the frames due (possibly none) and the strength settings → { swell, shift, sparkle }, each 0 to MAX_VOICE. */
    step(frames, { bass = 1, mid = 1, treble = 1 } = {}) {
      const { idle, env } = levels.step(frames ?? [], LEVEL_SETTINGS);
      out = {
        swell: ease(out.swell, idle ? 0 : strong(env.bass, bass)),
        shift: ease(out.shift, idle ? 0 : strong(env.mid, mid)),
        sparkle: ease(out.sparkle, idle ? 0 : strong(env.treble, treble)),
      };
      return out;
    },
    reset() {
      levels.reset();
      out = { swell: 0, shift: 0, sparkle: 0 };
    },
    /** The current smoothed levels (for the Microphone panel). */
    get levels() {
      return levels.levels;
    },
  };
}
