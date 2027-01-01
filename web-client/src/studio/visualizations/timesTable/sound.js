// The times-table circle with sound (specs/010-studio-library-wiki/contracts/sound-version.md §3).
import timesTable from "./index.js";
import { createSoundVersion } from "../soundVersion/create.js";
import { reach, STEP_S } from "../soundVersion/motion.js";

const FROM = 2;
const PUSH_STEPS = 12; // a beat's push takes 0.2 s

function createDrive() {
  let m;
  let push; // what is left of it, and how much a step
  let each;
  function reset() {
    m = FROM;
    push = each = 0;
  }
  reset();
  return {
    step({ mid, treble, beat, values }) {
      if (beat) {
        push = 0.3 * reach(beat);
        each = push / PUSH_STEPS;
      }
      m += (0.1 + 1.1 * reach(mid)) * STEP_S + Math.min(push, each);
      push = Math.max(0, push - each);
      // With m + N every line goes where it goes with m: so the way is a circle, and nobody sees where it closes.
      while (m >= FROM + values.N) m -= values.N;
      return { values: { m, opacity: 0.45 + 0.55 * reach(treble) } };
    },
    reset,
  };
}

export default createSoundVersion({
  id: "audio-times-table",
  base: timesTable,
  keep: { N: { default: 300 }, palette: { default: "electric-neon" } },
  fixed: { animate: false },
  moves: { bass: "beats push it on", mid: "it grows faster", treble: "the lines light up" },
  presets: [
    { id: "classic", name: "300 points", values: {} },
    { id: "fine", name: "600 points", values: { N: 600, palette: "tropical-paradise" } },
    { id: "coarse", name: "60 points", values: { N: 60, palette: "cividis" } },
  ],
  thumbnail: { values: { demo: true }, steps: 420 },
  createDrive,
});
