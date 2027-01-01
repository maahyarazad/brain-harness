// Audio-reactive fluid: the "Sync Audio Visual" section's first visualization (specs/006-sync-audio-visual/
// contracts/audio-fluid-module.md). The fluid simulation from "Simulation and emergence", driven by the
// microphone: the browser sends the sound to the server's /fft, gets its spectra back, and the fluid reacts to every
// sound that stands out from the room's noise. Its only setting is the palette.
// Listening starts only from an action, never in create().
import { openGpu } from "../_shared/gpu/index.js";
import { paletteKnob, PALETTE_OPTIONS, VIVID_PALETTE_OPTIONS } from "../../core/palettes.js";
import { createFluidInstance } from "../fluid/gpu.js";
import { createUnsupported } from "../fluid/index.js";
import { createAudioController } from "../../audio/audioController.js";
import { createAudioFluidInstance, withFluidValues } from "./instance.js";

export default {
  id: "audio-fluid",
  name: "Audio-reactive fluid",
  animated: true,
  random: false,
  interactive: true,
  multiTouch: true,
  stepsPerFrame: 1,
  actions: [
    { id: "mic", label: "Microphone", title: "Listen to the microphone (M)", key: "m" },
    { id: "stop", label: "Stop", title: "Stop listening (S)", key: "s" },
    { id: "download", label: "Download data", title: "Save the analysed sound as JSON (D)", key: "d" },
  ],
  knobs: [
    // The vivid palettes first, then the studio's usual ones.
    paletteKnob("palette", "magma", { options: [...VIVID_PALETTE_OPTIONS, ...PALETTE_OPTIONS] }),
    // Only for the catalog picture (thumbnail below): a generated pulse while no source is active. Not shown.
    { key: "demo", label: "Demonstration pulse", type: "toggle", default: false, hidden: true },
  ],
  presets: [],
  // The catalog picture shows the demonstration pulse (no audio is needed to make it).
  thumbnail: { values: { demo: true }, steps: 180 },
  create(canvas, config, ctx) {
    let inst = null;
    const gpu = openGpu(canvas, {
      need: ["halfFloatTarget"],
      ctx,
      onUnrecovered: () => inst?.handleUnrecovered?.(),
    });
    if (!gpu) return createUnsupported(canvas, ctx);
    const fluid = createFluidInstance(canvas, gpu, withFluidValues(config), ctx, { opening: false });
    // The sound is analysed on the server (/fft, research R31), so the controller needs no graphics context.
    // Random (../random/) hands over the controller its visualizations share; on its own, each makes one.
    const controller = ctx.audio ?? createAudioController({ ctx });
    inst = createAudioFluidInstance({ config, ctx, fluid, controller });
    return inst;
  },
};
