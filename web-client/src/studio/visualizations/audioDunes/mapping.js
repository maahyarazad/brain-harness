// From feature frames to the dunes' drive (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §9;
// research R28). Pure. The voice rules (voice only, the −45 dBFS noise gate with 3 dB of hysteresis, auto
// sensitivity, the 30 ms attack and the release, the 15-step hold) are those of the audio-reactive fluid, from
// audio/levels.js: frames that are not voice, however loud, leave the flight calm.
import { createLevels, centroidPosition } from "../../audio/levels.js";
import * as C from "./config.js";

/** A syllable's burst decays with this time constant (s). */
export const BURST_DECAY_S = 0.35;
/** The tint follows the voice's brightness with this time constant (s), and is held while quiet. */
export const TINT_EASE_S = 0.3;
const LIFT_CALM = 0.05;
const SWELL_FULL = 1.25;
const ZERO = Object.freeze({ bass: 0, mid: 0, treble: 0, power: 0 });

/** The drive with nothing said: the calm value of every field. */
export const CALM = Object.freeze({ speed: C.CALM_SPEED, lift: LIFT_CALM, burst: 0, sparkle: 0, swell: 1 });

export function createDunesMapping() {
  const levels = createLevels();
  let burst = 0;
  let tint = 0.5;

  function reset() {
    levels.reset();
    burst = 0;
    tint = 0.5;
  }

  return {
    /**
     * One fixed step: the frames due (possibly none) → { speed, lift, burst, sparkle, swell, tint, bands, voiced }.
     * When quiet every level target is 0, so the fields fall to their calm values; `burst` decays; `tint` holds.
     */
    step(frames) {
      const r = levels.step(frames ?? [], {});
      // Idle (no data, levels under the gate): levels.js stops following, so the levels count as exactly zero here,
      // and the flight is back to calm rather than a hair above it.
      const lv = r.idle ? ZERO : r.env;
      burst = r.onset ? 1 : burst * Math.exp(-C.DT / BURST_DECAY_S);
      const voiced = !r.idle && r.gateOpen;
      if (voiced && r.held && Number.isFinite(r.held.centroid)) {
        tint += (centroidPosition(r.held.centroid) - tint) * (1 - Math.exp(-C.DT / TINT_EASE_S));
      }
      const bands = new Float32Array(C.BANDS);
      const spectrum = voiced ? r.held?.spectrum : null;
      if (spectrum) for (let i = 0; i < C.BANDS; i++) bands[i] = Math.min(1, Math.max(0, spectrum[i] ?? 0));
      return {
        speed: C.CALM_SPEED + (C.MAX_SPEED - C.CALM_SPEED) * lv.power,
        lift: LIFT_CALM + (1 - LIFT_CALM) * lv.mid,
        burst,
        sparkle: lv.treble,
        swell: 1 + (SWELL_FULL - 1) * lv.bass,
        tint,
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
