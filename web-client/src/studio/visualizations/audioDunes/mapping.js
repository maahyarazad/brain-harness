// From feature frames to the dunes' drive (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §9;
// research R28). Pure. The rules (which sounds count, the −45 dBFS noise gate with 3 dB of hysteresis, auto
// sensitivity, the 30 ms attack and the release, the 15-step hold) are those of the audio-reactive fluid, from
// audio/levels.js: the room's steady noise, however loud, leaves the dust calm.
// The drive moves the dust only: the landscape is a steady background (specs/007-kaleidoscope-random, FR-011),
// each range of sound its own grains (FR-016).
import { createLevels } from "../../audio/levels.js";
import * as C from "./config.js";

const ZERO = Object.freeze({ bass: 0, mid: 0, treble: 0 });

/** The drive without a sound. */
export const CALM = ZERO;

export function createDunesMapping() {
  const levels = createLevels();

  return {
    /**
     * One fixed step: the frames due (possibly none) → { bass, mid, treble, bands, sounding }: how strongly each range
     * moves its own grains (0 to 1). When quiet every level falls to 0.
     */
    step(frames) {
      const r = levels.step(frames ?? [], {});
      // Idle (no data, levels under the gate): levels.js stops following, so the levels count as exactly zero here,
      // and the dust lies still rather than a hair above its rest.
      const lv = r.idle ? ZERO : r.env;
      const sounding = !r.idle && r.gateOpen;
      const bands = new Float32Array(C.BANDS);
      const spectrum = sounding ? (r.held.above ?? r.held).spectrum : null;
      if (spectrum) for (let i = 0; i < C.BANDS; i++) bands[i] = Math.min(1, Math.max(0, spectrum[i] ?? 0));
      return {
        bass: lv.bass,
        mid: lv.mid,
        treble: lv.treble,
        bands,
        sounding,
      };
    },
    reset: () => levels.reset(),
    /** The current smoothed levels (for the Microphone panel). */
    get levels() {
      return levels.levels;
    },
  };
}
