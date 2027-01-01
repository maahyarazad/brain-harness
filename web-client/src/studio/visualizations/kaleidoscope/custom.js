// "Kaleidoscope" (specs/007-kaleidoscope-random spec Story 2): a drawn-in-code likeness of kaleidoscope_sample.mp4 that
// follows sounds and music, with settings. Every knob starts at instance.js DEFAULTS, so it opens as the picture that
// Random shows (index.js). Its id is from the time when there was another entry without settings: links and saved
// visualizations carry it (specs/009-sound-kaleidoscope-downloads, FR-011).
import { paletteKnob, PALETTE_OPTIONS, VIVID_PALETTE_OPTIONS, EMBER_OPTION } from "../../core/palettes.js";
import { SOUND_ACTIONS } from "../../audio/soundDrive.js";
import { createKaleidoscope, prepareKaleidoscope } from "./create.js";
import { DEFAULTS } from "./instance.js";
import { turnsOf } from "./turns.js";

const range = (key, label, min, max, step, group, extra = {}) => ({ key, label, type: "range", min, max, step, default: DEFAULTS[key], group, ...extra });

/** While the presets take turns, they decide the picture, so the settings for it would do nothing. */
const unlessInTurn = { when: (v) => !v.inTurn };

const PRESETS = [
  { id: "original", name: "Original", values: {} },
  { id: "snowflake", name: "Snowflake", values: { segments: "6", zoom: 1.1, spin: 4, palette: "cividis" } },
  { id: "mandala", name: "Mandala", values: { segments: "12", zoom: 0.8, spin: -3, speed: 0.6 } },
  { id: "neon", name: "Neon", values: { segments: "8", palette: "cyberpunk", saturation: 1.3, sparks: 2 } },
  { id: "carpet", name: "Carpet", values: { zoom: 0.5, speed: 0.4, warp: 0, palette: "vibrant-luxury" } },
  { id: "loud", name: "Loud", values: { bass: 3, mid: 3, treble: 3 } },
  // Every preset above with a look of its own, one after the other (turns.js). At these strengths a full level just
  // reaches the shader's limits, so a louder sound always shows more.
  { id: "in-turn", name: "All in turn", values: { inTurn: true, sensitivity: 2, bass: 1.8, mid: 1.7, treble: 1.6 } },
];
const TURNS = turnsOf(PRESETS, DEFAULTS);

export default {
  id: "kaleidoscope-custom",
  name: "Kaleidoscope",
  animated: true,
  random: false,
  interactive: true,
  stepsPerFrame: 1,
  actions: SOUND_ACTIONS,
  quality: { scale: { low: 0.6, medium: 1, high: 1 }, levers: { low: { samples: 1 }, medium: { samples: 1 }, high: { samples: 4 } } },
  knobs: [
    { key: "inTurn", label: "Change between the presets", type: "toggle", default: DEFAULTS.inTurn },
    {
      key: "segments",
      label: "Mirror segments",
      type: "choice",
      default: DEFAULTS.segments,
      group: "Mirrors",
      options: [4, 6, 8, 10, 12, 16].map((n) => ({ value: String(n), label: n === 4 ? "4 (original)" : String(n) })),
      ...unlessInTurn,
    },
    range("zoom", "Zoom", 0.4, 3, 0.05, "Mirrors", unlessInTurn),
    range("rotation", "Rotation (°)", 0, 360, 1, "Mirrors", unlessInTurn),
    range("spin", "Spin (° per second)", -45, 45, 1, "Mirrors", unlessInTurn),
    range("speed", "Speed", 0, 3, 0.05, "Pattern", unlessInTurn),
    range("detail", "Detail", 0.4, 2, 0.05, "Pattern", unlessInTurn),
    range("warp", "Warp", 0, 4, 0.1, "Pattern", unlessInTurn),
    range("sparks", "Sparks", 0, 4, 0.1, "Pattern", unlessInTurn),
    { ...paletteKnob("palette", DEFAULTS.palette, { options: [EMBER_OPTION, ...VIVID_PALETTE_OPTIONS, ...PALETTE_OPTIONS] }), group: "Colour", ...unlessInTurn },
    range("saturation", "Saturation", 0, 2, 0.05, "Colour", unlessInTurn),
    range("contrast", "Contrast", 0.5, 1.6, 0.05, "Colour", unlessInTurn),
    range("sensitivity", "Sensitivity", 1, 3, 0.1, "Sound"),
    range("bass", "Low sounds: swell", 0, 3, 0.1, "Sound"),
    range("mid", "Middle sounds: shift", 0, 3, 0.1, "Sound"),
    range("treble", "Bright sounds: sparks", 0, 3, 0.1, "Sound"),
  ],
  presets: PRESETS,
  thumbnail: { presetId: "mandala", steps: 0, quality: 0.6 },
  prepare: prepareKaleidoscope,
  create: (canvas, config, ctx) => createKaleidoscope(canvas, config, ctx, { turns: TURNS }),
};
