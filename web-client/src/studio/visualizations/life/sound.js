// Game of Life with sound (specs/010-studio-library-wiki/contracts/sound-version.md §3).
import life from "./index.js";
import { createSoundVersion } from "../soundVersion/create.js";
import { pick, reach } from "../soundVersion/motion.js";

const CALM_RATE = 6 / 60; // generations a step
const FAST_RATE = 30 / 60;
const ALIVE_EVERY_S = 10;
/** New cells: what one moment may bring, and how fast that fills up again. Together at most 200 in any second. */
const BUDGET = 40;
const REFILL = 160 / 60;

/** Five cells that go on growing for a thousand generations (the R-pentomino), and five that fly away (a glider). */
const GROUP = [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]];
const GLIDER = [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]];

function createDrive({ rng }) {
  let budget = BUDGET;
  let sinceGroup = 0;

  /** The cells of a shape somewhere on the grid, turned one of eight ways, as points from 0 to 1. */
  function place(shape, size) {
    const w = size;
    const h = Math.round(size * 0.75);
    const cx = pick(rng, w);
    const cy = pick(rng, h);
    const [swap, flipX, flipY] = [rng() < 0.5, rng() < 0.5, rng() < 0.5];
    return shape.map(([a, b]) => {
      const x = flipX ? 2 - a : a;
      const y = flipY ? 2 - b : b;
      return { x: (((cx + (swap ? y : x)) % w) + 0.5) / w, y: (((cy + (swap ? x : y)) % h) + 0.5) / h };
    });
  }

  return {
    step({ mid, beat, ping, values }) {
      budget = Math.min(BUDGET, budget + REFILL);
      sinceGroup += 1 / 60;
      const shapes = [];
      if (beat) for (let i = 3 + Math.floor(reach(beat) * 4); i > 0; i--) shapes.push(GROUP);
      if (ping) for (let i = Math.floor(reach(ping) * 1.5); i >= 0; i--) shapes.push(GLIDER);
      if (!shapes.length && sinceGroup >= ALIVE_EVERY_S) shapes.push(GROUP);
      const inject = [];
      for (const shape of shapes) {
        if (budget < shape.length) break;
        budget -= shape.length;
        sinceGroup = 0;
        inject.push(...place(shape, values.size));
      }
      return { inject, rate: CALM_RATE + (FAST_RATE - CALM_RATE) * reach(mid) };
    },
    reset() {
      budget = BUDGET;
      sinceGroup = 0;
    },
  };
}

export default createSoundVersion({
  id: "audio-game-of-life",
  base: life,
  keep: { rule: {}, size: {}, wrap: {}, palette: { default: "tropical-paradise" } },
  moves: { bass: "beats add cells", mid: "faster", treble: "gliders" },
  presets: [
    { id: "conway", name: "Conway (B3/S23)", values: {} },
    { id: "highlife", name: "HighLife (B36/S23)", values: { rule: "B36/S23", palette: "sunset-explosion" } },
    { id: "large", name: "Large cells", values: { size: 72, palette: "magma" } },
  ],
  thumbnail: { values: { demo: true, size: 96 }, steps: 400 },
  createDrive,
});
