// Reaction–diffusion with sound (specs/010-studio-library-wiki/contracts/sound-version.md §3).
import grayScott from "./index.js";
import { createSoundVersion } from "../soundVersion/create.js";
import { reach, wave } from "../soundVersion/motion.js";

// Patterns live in a narrow, slanted strip of the two rates, between the original's presets "Maze stripes", "Coral" and
// "Mitosis". Beside it everything dies out, or becomes one flat color (the original's Animated sweep passes through that).
const STRIPES = { feed: 0.029, kill: 0.057 };
const CORAL = { feed: 0.0545, kill: 0.062 };
const SLOPE = (CORAL.kill - STRIPES.kill) / (CORAL.feed - STRIPES.feed);
const ALONG_S = 120;
const ACROSS_S = 47;
/** Spots to begin with, so that the picture is not empty for the first ten seconds. */
const FIRST_SPOTS = 14;
const ALIVE_EVERY_S = 20;
const SPECKS = 0.35; // a step, at most

function createDrive({ rng }) {
  let sinceSpot = 0;
  let first = FIRST_SPOTS;
  // Away from the edges, where a wide picture has nothing but background.
  const spot = () => ({ x: 0.04 + 0.92 * rng(), y: 0.04 + 0.92 * rng() });
  return {
    step({ mid, treble, beat, time }) {
      const feed = wave(time, ALONG_S, 0.031, 0.0545, 0.35);
      const kill = STRIPES.kill + (feed - STRIPES.feed) * SLOPE + wave(time, ACROSS_S, 0.0002, 0.0022);
      const towards = 0.6 * reach(mid);
      const mix = (calm, stripes) => calm + (stripes - calm) * towards;
      const inject = [];
      if (beat) for (let i = Math.floor(reach(beat) * 3); i >= 0; i--) inject.push(spot());
      else if (treble > 0 && rng() < SPECKS * reach(treble)) inject.push(spot());
      if (time > 0) for (; first > 0; first--) inject.push(spot());
      // One now and then, so that it never dies out.
      sinceSpot = inject.length ? 0 : sinceSpot + 1 / 60;
      if (sinceSpot >= ALIVE_EVERY_S) {
        inject.push(spot());
        sinceSpot = 0;
      }
      return { values: { feed: mix(feed, STRIPES.feed), kill: mix(kill, STRIPES.kill) }, inject };
    },
    reset() {
      sinceSpot = 0;
      first = FIRST_SPOTS;
    },
  };
}

export default createSoundVersion({
  id: "audio-gray-scott",
  base: grayScott,
  keep: { size: {}, palette: { default: "digital-future" } },
  moves: { bass: "beats drop spots", mid: "stripes", treble: "specks" },
  presets: [
    { id: "coral", name: "Coral", values: {} },
    { id: "large", name: "Large cells", values: { size: "128", palette: "viridis" } },
    { id: "fine", name: "Fine", values: { size: "384", palette: "magma" } },
  ],
  thumbnail: { values: { demo: true }, steps: 700 },
  createDrive,
});
