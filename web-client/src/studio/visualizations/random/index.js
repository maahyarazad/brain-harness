// "Random" (specs/007-kaleidoscope-random spec Story 3): the Sync Audio Visual visualizations in turn, changed at random
// every 3 to 5 minutes, always with their default settings. The visitor cannot change the settings here.
import { gpuMode, probeGpu } from "../_shared/gpu/index.js";
import { createUnsupported } from "../fluid/index.js";
import { createAudioController } from "../../audio/audioController.js";
import { createRng, randomSeed } from "../../core/rng.js";
import { ACTIONS } from "../kaleidoscope/create.js";
import { createRandomInstance } from "./instance.js";
import { VISUALS } from "./visuals.js";

export default {
  id: "audio-random",
  name: "Random",
  howItWorks:
    "Lets the Sync Audio Visual visualizations take turns: the fluid, the dunes and the kaleidoscope. " +
    "Each stays for a random three to five minutes and then fades into another, never the same one twice in a row. " +
    "Every visualization runs with its own default settings, so there is nothing to set here; open one from the catalog to change it. " +
    "Press Microphone once and it keeps listening through every change. Pause stops the picture, the listening and the clock. " +
    "The sound is sent to this site's server, where the FFTW library splits it into frequencies; nothing is stored there.",
  animated: true,
  random: false, // no Seed control: every visit is a new order
  interactive: true,
  multiTouch: true,
  stepsPerFrame: 1,
  actions: ACTIONS,
  knobs: [{ key: "demo", label: "Demonstration", type: "toggle", default: false, hidden: true }], // catalog picture only
  presets: [],
  thumbnail: { values: { demo: true }, steps: 180 },
  create(canvas, config, ctx) {
    if (gpuMode(ctx) === "off" || !probeGpu().ok) return createUnsupported(canvas, ctx); // none of them could run
    const controller = createAudioController({ ctx });
    // The catalog picture is the same every time; a visit is not.
    const rng = createRng(config.values.demo ? 0 : randomSeed());
    const inst = createRandomInstance({ canvas, config, ctx, controller, visuals: VISUALS, rng });
    if (inst) return inst;
    controller.destroy();
    return createUnsupported(canvas, ctx);
  },
};
