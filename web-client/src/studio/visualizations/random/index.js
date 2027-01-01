// "Random" (specs/007-kaleidoscope-random spec Story 3, specs/010-studio-library-wiki): all visualizations with sound in
// turn, changed at random every 3 to 5 minutes, always with their default settings. The visitor cannot change the settings
// here. It is what the Studio opens with.
import { createUnsupported } from "../fluid/index.js";
import { createAudioController } from "../../audio/audioController.js";
import { createRng, randomSeed } from "../../core/rng.js";
import { SOUND_ACTIONS } from "../../audio/soundDrive.js";
import { createRandomInstance } from "./instance.js";
import { createLoader } from "./loader.js";
import { ON_THE_PICTURE, VISUALS } from "./visuals.js";

const loader = createLoader(VISUALS);

export default {
  id: "audio-random",
  name: "Random",
  animated: true,
  random: false, // no Seed control: every visit is a new order
  interactive: true,
  multiTouch: true,
  stepsPerFrame: 1,
  actions: SOUND_ACTIONS,
  knobs: [{ key: "demo", label: "Demonstration", type: "toggle", default: false, hidden: true }], // catalog picture only
  presets: [],
  thumbnail: { values: { demo: true }, steps: 240 },
  /** Loads what is shown first; the viewer waits for it before it makes the instance. */
  prepare: (config, { listening = false } = {}) => loader.prepare({ ids: config.values.demo ? ON_THE_PICTURE : null, listening, rng: createRng(randomSeed()) }),
  create(canvas, config, ctx) {
    const controller = ctx.audio ?? createAudioController({ ctx });
    // The catalog picture is the same every time; a visit is not.
    const rng = createRng(config.values.demo ? 0 : randomSeed());
    const inst = createRandomInstance({ canvas, config, ctx, controller, loader, onPicture: ON_THE_PICTURE, rng });
    if (inst) return inst;
    controller.destroy();
    return createUnsupported(canvas, ctx);
  },
};
