// "Audio-reactive dunes" (specs/006-sync-audio-visual spec Story 8, FR-039 to FR-045;
// contracts/audio-dunes-module.md): sound moves the dust over dark, steadily passing dunes, drawn on the graphics
// card after the blueprint dunes-glsl-architecture.pdf. It needs WebGL 2; without it (and in jsdom), create()
// returns a still picture with a message. create() starts no audio and no analysis: the Microphone button does.
import { openGpu } from "../_shared/gpu/index.js";
import { paletteKnob, DARK_DUNE_OPTIONS } from "../../core/palettes.js";
import { createAudioController } from "../../audio/audioController.js";
import { createDunesRenderer } from "./renderer.js";
import { createDunesInstance } from "./instance.js";
import { HORIZON_FRAC, PAL_SKY_TOP, PAL_SKY_HORIZON } from "./config.js";
import { NO_WEBGL2_DUNES, SOUND_PATH_RATE } from "../../core/wording.js";

export const UNSUPPORTED_TEXT = NO_WEBGL2_DUNES;

/** The palette's colour at t (0–1) as a CSS colour. */
function cssAt(lut, t) {
  const i = Math.round(Math.min(1, Math.max(0, t)) * 255) * 3;
  return `rgb(${lut[i]}, ${lut[i + 1]}, ${lut[i + 2]})`;
}

/**
 * Without WebGL 2 (or with ?gpu=off, or in jsdom): a still sky, from the palette's top colour to its horizon colour,
 * drawn with the 2D canvas, and a message (§14). `unsupported` hides the action bar, so no audio is ever captured.
 */
export function createDunesUnsupported(canvas, config, ctx) {
  const g = canvas.getContext?.("2d") ?? null;
  let palette = config?.values?.palette ?? "dusk";
  const paint = () => {
    if (!g) return;
    const lut = ctx.palette(palette);
    const sky = g.createLinearGradient(0, 0, 0, canvas.height * HORIZON_FRAC);
    sky.addColorStop(0, cssAt(lut, PAL_SKY_TOP));
    sky.addColorStop(1, cssAt(lut, PAL_SKY_HORIZON));
    g.fillStyle = sky;
    g.fillRect(0, 0, canvas.width, canvas.height);
  };
  paint();
  ctx.showMessage({ text: UNSUPPORTED_TEXT, backdrop: "soft" }); // the still sky stays visible around the text (FR-044)
  return {
    unsupported: true,
    path: "processor",
    update(c, changed = []) {
      if (!changed.includes("palette")) return;
      palette = c.values.palette;
      paint();
    },
    resize: paint,
    setQuality() {},
    step() {},
    render() {},
    reset() {},
    action() {},
    setPlaying() {},
    pointer: () => false,
    destroy() {
      ctx.clearMessage();
    },
  };
}

export default {
  id: "audio-dunes",
  name: "Audio-reactive dunes",
  howItWorks:
    "Press Microphone, allow access, and play music, sing or speak: the sound moves the dust over the dunes. " +
    `${SOUND_PATH_RATE} ` +
    "The room's steady noise, such as a fan, hum or hiss, is ignored (one that starts later, after about ten seconds), and when it is quiet the dust settles. " +
    "The dunes are a dark, steady background that sound never changes. Low sounds bounce a few big grains close to you, middle sounds the sand at a middle distance, and bright sounds such as cymbals or an 's' the fine sand far away and the glints. " +
    "The dunes are drawn one screen column at a time from a horizon that hides whatever lies behind a nearer crest, " +
    "with up to 110,000 grains of dust that never leave the graphics card.",
  animated: true,
  random: false,
  interactive: true,
  multiTouch: false,
  stepsPerFrame: 1,
  actions: [
    { id: "mic", label: "Microphone", title: "Listen to the microphone (M)", key: "m" },
    { id: "stop", label: "Stop", title: "Stop listening (S)", key: "s" },
    { id: "download", label: "Download data", title: "Save the analysed sound as JSON (D)", key: "d" },
  ],
  knobs: [
    paletteKnob("palette", "dusk", { options: DARK_DUNE_OPTIONS }),
    { key: "demo", label: "Demonstration drive", type: "toggle", default: false, hidden: true }, // catalog picture only
  ],
  presets: [],
  thumbnail: { values: { demo: true }, steps: 240 },
  create(canvas, config, ctx) {
    let inst = null;
    const gpu = openGpu(canvas, { need: ["webgl2"], ctx, onUnrecovered: () => inst?.handleUnrecovered() });
    if (!gpu) return createDunesUnsupported(canvas, config, ctx);
    let renderer;
    try {
      renderer = createDunesRenderer(gpu, {
        width: canvas.width,
        height: canvas.height,
        dpr: ctx.dpr,
        palette: ctx.palette(config.values.palette),
        seed: config.seed ?? 0,
      });
      // Compile and link every program now, so a device that cannot run them gets the still picture, not an error.
      for (const prog of Object.values(renderer.programs)) gpu.useProgram(prog);
    } catch (err) {
      console.warn("Audio-reactive dunes: the graphics programs could not be built.", err);
      renderer?.destroy();
      gpu.dispose();
      return createDunesUnsupported(canvas, config, ctx);
    }
    // Random (../random/) hands over the controller its visualizations share; on its own, each makes one.
    const controller = ctx.audio ?? createAudioController({ ctx });
    inst = createDunesInstance({ config, ctx, renderer, controller, gpu });
    return inst;
  },
};
