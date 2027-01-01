// The Julia set with sound (specs/010-studio-library-wiki/contracts/sound-version.md §3).
import julia, { createJulia } from "./index.js";
import { createSoundVersion } from "../soundVersion/create.js";
import { reach, STEP_S } from "../soundVersion/motion.js";

// Once around the heart of the Mandelbrot set, just outside its edge. On that edge lie the most detailed Julia sets; on
// the circle of the original's Animated sweep, half of the way is pale dust.
const OUTSIDE = 1.035;
const INSIDE = 0.965;
const ROUND_S = 120;
const START = 2.3; // near the Douady rabbit
const TAU = 2 * Math.PI;

/** The original, but each change is drawn within its frame (mandelbrot/escapeView.js). */
export const liveJulia = { ...julia, create: (canvas, config, ctx) => createJulia(canvas, config, ctx, { live: true }) };

function createDrive() {
  let angle = START;
  return {
    step({ bass, mid, treble, time }) {
      angle = (angle + (TAU / ROUND_S) * (1 + 3 * reach(mid)) * STEP_S) % TAU;
      // Inwards, where the shapes are full and in one piece.
      const size = OUTSIDE - (OUTSIDE - INSIDE) * reach(bass);
      const tremble = 0.006 * reach(treble);
      return {
        values: {
          cRe: size * (Math.cos(angle) / 2 - Math.cos(2 * angle) / 4) + tremble * Math.sin(TAU * 5.3 * time),
          cIm: size * (Math.sin(angle) / 2 - Math.sin(2 * angle) / 4) + tremble * Math.cos(TAU * 6.7 * time),
        },
      };
    },
    reset() {
      angle = START;
    },
  };
}

export default createSoundVersion({
  id: "audio-julia",
  base: liveJulia,
  keep: { palette: {}, smooth: {} },
  fixed: { iterations: 200 },
  moves: { bass: "the shapes fill out", mid: "they change faster", treble: "they tremble" },
  presets: [
    { id: "glow", name: "Glow", values: {} },
    { id: "ice", name: "Ice", values: { palette: "cividis" } },
    { id: "bands", name: "Bands", values: { smooth: false, palette: "twilight" } },
  ],
  thumbnail: { values: { demo: true }, steps: 900 },
  createDrive,
});
