// The Lorenz attractor with sound (specs/010-studio-library-wiki/contracts/sound-version.md §3).
import lorenz from "./index.js";
import { createSoundVersion } from "../soundVersion/create.js";
import { reach, STEP_S } from "../soundVersion/motion.js";

const CALM_RHO = 28; // the butterfly
const WIDE_RHO = 45;
const TURN_S = 50;

const createDrive = () => ({
  step({ bass, mid, treble, pointer, view }) {
    const turn = ((2 * Math.PI) / TURN_S) * (1 + 7 * reach(mid)) * STEP_S;
    return {
      values: { rho: CALM_RHO + (WIDE_RHO - CALM_RHO) * reach(bass) },
      // While the visitor drags it, the view is theirs; it goes on from where they let go.
      ...(pointer.held ? {} : { view: { ...view, yaw: (view.yaw + turn) % (2 * Math.PI) } }),
      rate: lorenz.stepsPerFrame * (1 + reach(treble)),
    };
  },
  reset() {},
});

export default createSoundVersion({
  id: "audio-lorenz",
  base: lorenz,
  keep: { trail: {}, palette: { default: "sunset-explosion" } },
  moves: { bass: "the wings widen", mid: "it turns faster", treble: "the points run faster" },
  presets: [
    { id: "classic", name: "Classic butterfly", values: {} },
    { id: "long", name: "Long trails", values: { trail: 12000, palette: "tropical-paradise" } },
    { id: "comet", name: "Comets", values: { trail: 600, palette: "cividis" } },
  ],
  warmUp: 9000, // by then the two lines have parted, and both wings are full
  thumbnail: { values: { demo: true, trail: 6000 }, steps: 1500 },
  createDrive,
});
