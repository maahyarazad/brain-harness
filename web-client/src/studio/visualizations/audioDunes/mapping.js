// From feature frames to the dunes' drive (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §9;
// research R28). Pure. The voice rules (voice only, the −45 dBFS noise gate with 3 dB of hysteresis, auto
// sensitivity, the 30 ms attack and the release, the 15-step hold) are those of the audio-reactive fluid, from
// audio/levels.js: frames that are not voice, however loud, leave the dust calm.
// The drive moves the dust only: the landscape is a steady background (specs/007-kaleidoscope-random, FR-011, FR-013).
import { createLevels } from "../../audio/levels.js";
import * as C from "./config.js";

/** A syllable's burst decays with this time constant (s). */
export const BURST_DECAY_S = 0.35;
const LIFT_CALM = 0.05;
/** How far a low voice alone raises the dust, as a share of what the mid range does. */
const LIFT_BASS = 0.7;
const ZERO = Object.freeze({ bass: 0, mid: 0, treble: 0, power: 0 });

/** The drive with nothing said: the calm value of every field. */
export const CALM = Object.freeze({ lift: LIFT_CALM, burst: 0, sparkle: 0 });

export function createDunesMapping() {
  const levels = createLevels();
  let burst = 0;

  function reset() {
    levels.reset();
    burst = 0;
  }

  return {
    /**
     * One fixed step: the frames due (possibly none) → { lift, burst, sparkle, bands, voiced }.
     * When quiet every level target is 0, so the fields fall to their calm values; `burst` decays.
     */
    step(frames) {
      const r = levels.step(frames ?? [], {});
      // Idle (no data, levels under the gate): levels.js stops following, so the levels count as exactly zero here,
      // and the dust is back to calm rather than a hair above it.
      const lv = r.idle ? ZERO : r.env;
      burst = r.onset ? 1 : burst * Math.exp(-C.DT / BURST_DECAY_S);
      const voiced = !r.idle && r.gateOpen;
      const bands = new Float32Array(C.BANDS);
      const spectrum = voiced ? r.held?.spectrum : null;
      if (spectrum) for (let i = 0; i < C.BANDS; i++) bands[i] = Math.min(1, Math.max(0, spectrum[i] ?? 0));
      return {
        lift: LIFT_CALM + (1 - LIFT_CALM) * Math.max(lv.mid, LIFT_BASS * lv.bass),
        burst,
        sparkle: lv.treble,
        bands,
        voiced,
      };
    },
    reset,
    /** The current smoothed levels (for the Microphone panel). */
    get levels() {
      return levels.levels;
    },
  };
}
