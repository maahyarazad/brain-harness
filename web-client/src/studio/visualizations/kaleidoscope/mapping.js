// From the voice to the kaleidoscope (specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md §4). Pure.
// The change is meant to be slight: low sounds swell the centre, the middle of the voice shifts the pattern, and
// bright sounds add sparks. With nothing said every value is 0, so the picture is exactly the silent cycle. The
// voice rules (voice only, the noise gate, attack and release) are the ones the fluid and the dunes use.
import { createLevels } from "../../audio/levels.js";

/** On top of the levels' own smoothing, so the picture leans rather than jumps (seconds). */
const EASE_S = 0.12;
const EASE = 1 - Math.exp(-1 / 60 / EASE_S);
const STILL = 1e-4;

export function createKaleidoscopeMapping() {
  const levels = createLevels();
  let out = { swell: 0, shift: 0, sparkle: 0 };

  const ease = (from, to) => {
    const v = from + (to - from) * EASE;
    return to === 0 && v < STILL ? 0 : v;
  };

  return {
    /** One step: the frames due (possibly none) and the strength settings → { swell, shift, sparkle }, each from 0. */
    step(frames, { bass = 1, mid = 1, treble = 1 } = {}) {
      const { idle, env } = levels.step(frames ?? [], {});
      out = {
        swell: ease(out.swell, idle ? 0 : env.bass * bass),
        shift: ease(out.shift, idle ? 0 : env.mid * mid),
        sparkle: ease(out.sparkle, idle ? 0 : env.treble * treble),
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
