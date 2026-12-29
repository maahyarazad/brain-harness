// "Audio-reactive dunes" (specs/006-sync-audio-visual spec Story 8, FR-039 to FR-045;
// contracts/audio-dunes-module.md): the voice flies the camera over glowing sand dunes, drawn on the graphics
// card after the blueprint dunes-glsl-architecture.pdf. It needs WebGL 2; without it (and in jsdom), create()
// returns a still picture with a message. create() starts no audio and no analysis: the Microphone button does.
import { openGpu } from "../_shared/gpu/index.js";
import { paletteKnob, PALETTE_OPTIONS, VIVID_PALETTE_OPTIONS, DUSK_OPTION } from "../../core/palettes.js";
import { createAudioController } from "../../audio/audioController.js";
import { createDunesRenderer } from "./renderer.js";
import { createDunesInstance } from "./instance.js";
import { HORIZON_FRAC, PAL_SKY_TOP, PAL_SKY_HORIZON } from "./config.js";

export const UNSUPPORTED_TEXT = "The dunes need WebGL 2, which this browser or device doesn't offer. The other visualizations still work.";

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
    "Press Microphone, allow access, and speak or sing: your voice flies you over the dunes. " +
    "The sound is sent to this site's server, where the FFTW library splits it into frequencies 86 times a second; nothing is stored there. " +
    "Only voice counts: fans, hum, claps and hiss are ignored, and when you are quiet the flight glides calmly and the dust settles. " +
    "Talking speeds the flight up, each syllable kicks up a puff of dust, bright 's' and 't' sounds make glints sparkle, " +
    "low voices swell the dunes, and the colours follow how bright your voice is. " +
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
    paletteKnob("palette", "dusk", { options: [DUSK_OPTION, ...VIVID_PALETTE_OPTIONS, ...PALETTE_OPTIONS] }),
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
