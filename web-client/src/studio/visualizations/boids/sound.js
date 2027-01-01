// Boids with sound (specs/010-studio-library-wiki/contracts/sound-version.md §3). The flock can follow one point only, and
// that is the visitor's as long as their pointer is on the picture: it attracts, and scares with Shift, whether a
// microphone is on or not. Without it, each beat scares the flock from some place at the edge: from the middle, one beat
// after the other would push all birds into the corners.
import boids from "./index.js";
import { createSoundVersion } from "../soundVersion/create.js";
import { reach } from "../soundVersion/motion.js";

const SCARE_STEPS = 24; // 0.4 s at most; 0.3 s for a full beat
const SPEED = 3;
const MAX_SPEED = 6;

function createDrive({ rng }) {
  let scare = 0; // steps left in which the flock flees
  let burst = 0; // steps left in which it is faster
  /** A point on the edge of the picture. */
  function edge() {
    const along = rng();
    const side = rng() < 0.5 ? 0 : 1;
    return rng() < 0.5 ? { x: along, y: side } : { x: side, y: along };
  }

  return {
    step({ mid, treble, beat, pointer, values }) {
      const events = [];
      const steps = Math.round(SCARE_STEPS * reach(beat));
      if (pointer.inside) scare = 0; // the visitor's pointer has taken its place
      if (steps && !pointer.inside && values.pointerMode !== "off") {
        scare = steps;
        events.push({ type: "move", ...edge(), shiftKey: true });
      } else if (steps) burst = steps;
      else if (scare > 0 && --scare === 0) events.push({ type: "leave", x: 0, y: 0 });
      const speed = SPEED * (1 + 0.8 * reach(treble)) * (burst > 0 ? 1.5 : 1);
      if (burst > 0) burst--;
      return { values: { alignment: 1 + reach(mid), cohesion: 1 + 0.6 * reach(mid), maxSpeed: Math.min(MAX_SPEED, speed) }, events };
    },
    reset() {
      scare = burst = 0;
    },
  };
}

export default createSoundVersion({
  id: "audio-boids",
  base: boids,
  keep: { count: { default: 600 }, separation: {}, radius: {}, pointerMode: {}, palette: { default: "tropical-paradise" } },
  moves: { bass: "beats scare them", mid: "closer together", treble: "faster" },
  presets: [
    { id: "flock", name: "Flock", values: {} },
    { id: "school", name: "Tight school", values: { separation: 1, radius: 70, count: 800 } },
    { id: "loners", name: "Loners", values: { separation: 3, palette: "electric-neon" } },
  ],
  thumbnail: { values: { demo: true }, steps: 300 },
  createDrive,
});
