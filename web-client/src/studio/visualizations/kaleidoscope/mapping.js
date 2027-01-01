// From sound to the kaleidoscope (specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md §4). Pure. Low sounds swell
// the centre, middle ones shift the pattern, and bright ones add sparks. Without a sound every value is 0, so the picture is
// exactly the silent cycle. The levels are those of every sound version (audio/soundDrive.js).
import { createSoundDrive, MAX_LEVEL } from "../../audio/soundDrive.js";

export { soundGateFor } from "../../audio/soundDrive.js";
/** The most any value reaches: a full level at the strongest setting. */
export const MAX_VOICE = MAX_LEVEL;

export function createKaleidoscopeMapping() {
  const sound = createSoundDrive();
  return {
    /** One step: the frames due (possibly none) and the sound settings → { swell, shift, sparkle }, each 0 to MAX_VOICE. */
    step(frames, settings) {
      const { bass, mid, treble } = sound.step(frames, settings);
      return { swell: bass, shift: mid, sparkle: treble };
    },
    reset: sound.reset,
    /** The current smoothed levels (for the Microphone panel). */
    get levels() {
      return sound.levels;
    },
  };
}
