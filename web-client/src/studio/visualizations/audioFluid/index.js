// Audio-reactive fluid: the "Sync Audio Visual" section's visualization (specs/006-sync-audio-visual/
// contracts/audio-fluid-module.md). The fluid simulation from "Simulation and emergence", driven by sound
// that the server analyses with FFTW. Audio starts only from an action, never in create().
import { openGpu } from "../_shared/gpu/index.js";
import { paletteKnob } from "../../core/palettes.js";
import { createFluidInstance } from "../fluid/gpu.js";
import { createUnsupported } from "../fluid/index.js";
import { levelValues } from "../fluid/kernel.js";
import { createAudioSession, browserAudioDeps } from "../../audio/audioSession.js";
import { createAudioFluidInstance } from "./instance.js";

export default {
  id: "audio-fluid",
  name: "Audio-reactive fluid",
  howItWorks:
    "Play a song with Audio file… or use your Microphone, and the fluid moves to the sound. " +
    "The sound is sent to this site's server, where the FFTW library splits it into frequencies 86 times a second; nothing is stored there. " +
    "Bass makes big surges of ink rise from the bottom, the middle of the range keeps a swirl turning, and high, bright sounds scatter small sparks. " +
    "The colour of new ink follows how bright the sound is. With a file, the music is held back a fraction of a second so that what you see lines up with what you hear. " +
    "Bass push, Mid swirl and Treble sparkle set how strongly each part of the sound moves the fluid (0 turns it off). Sensitivity on Auto makes quiet and loud recordings move it alike; " +
    "Smoothing makes it follow the sound more gently. Pause and Play also pause and resume the music, and you can still stir the fluid with your finger or mouse. " +
    "Download data saves what was analysed as a JSON file. With no sound, a gentle demonstration pulse shows what it does.",
  animated: true,
  random: true,
  interactive: true,
  multiTouch: true,
  stepsPerFrame: 1,
  actions: [
    { id: "mic", label: "Microphone", title: "Listen to the microphone (M)", key: "m" },
    { id: "file", label: "Audio file…", title: "Play an audio file from this device (F)", key: "f" },
    { id: "stop", label: "Stop", title: "Stop the sound (S)", key: "s" },
    { id: "download", label: "Download data", title: "Save the analysed sound as JSON (D)", key: "d" },
  ],
  knobs: [
    { key: "bassPush", label: "Bass push", type: "range", min: 0, max: 2, step: 0.05, default: 1 },
    { key: "midSwirl", label: "Mid swirl", type: "range", min: 0, max: 2, step: 0.05, default: 1 },
    { key: "trebleSparkle", label: "Treble sparkle", type: "range", min: 0, max: 2, step: 0.05, default: 1 },
    {
      key: "sensitivity",
      label: "Sensitivity",
      type: "choice",
      default: "auto",
      options: [
        { value: "auto", label: "Auto" },
        { value: "low", label: "Low" },
        { value: "medium", label: "Medium" },
        { value: "high", label: "High" },
      ],
    },
    { key: "smoothing", label: "Smoothing", type: "range", min: 0, max: 0.95, step: 0.05, default: 0.5 },
    {
      key: "colorFrom",
      label: "Color from",
      type: "choice",
      default: "brightness",
      options: [
        { value: "brightness", label: "Sound brightness" },
        { value: "cycle", label: "Palette cycle" },
      ],
    },
    { key: "curl", label: "Curl", type: "range", min: 0, max: 50, step: 1, default: 25 },
    { key: "velocityDissipation", label: "Velocity dissipation", type: "range", min: 0, max: 4, step: 0.01, default: 0.6 },
    { key: "densityDissipation", label: "Density dissipation", type: "range", min: 0.1, max: 4, step: 0.01, default: 1.2 },
    { key: "splatRadius", label: "Splat radius", type: "range", min: 0.05, max: 1, step: 0.01, default: 0.25 },
    paletteKnob("palette", "magma"),
  ],
  presets: [
    { id: "club", name: "Club", values: { bassPush: 1.6, midSwirl: 0.8, trebleSparkle: 0.6, smoothing: 0.3, curl: 30, velocityDissipation: 0.8 } },
    { id: "ambient", name: "Ambient", values: { bassPush: 0.5, midSwirl: 1.4, trebleSparkle: 0.4, smoothing: 0.8, densityDissipation: 0.4, velocityDissipation: 0.2 } },
    { id: "voice", name: "Voice", values: { bassPush: 0.4, midSwirl: 1.6, trebleSparkle: 1, sensitivity: "high", smoothing: 0.6 } },
    { id: "sparkle", name: "Sparkle", values: { bassPush: 0.8, midSwirl: 0.6, trebleSparkle: 2, smoothing: 0.2, curl: 45 } },
  ],
  sweep: {
    periodMs: 40000,
    targets: [
      { key: "curl", mode: "wave", min: 10, max: 45 },
      { key: "densityDissipation", mode: "wave", min: 0.4, max: 2, phase: 0.25 },
    ],
  },
  // The catalog picture shows the demonstration pulse (no audio is needed to make it).
  thumbnail: { steps: 180 },
  quality: { levers: { low: levelValues("low"), medium: levelValues("medium"), high: levelValues("high") } },
  create(canvas, config, ctx) {
    let inst = null;
    const gpu = openGpu(canvas, {
      need: ["halfFloatTarget"],
      ctx,
      onUnrecovered: () => inst?.handleUnrecovered?.(),
    });
    if (!gpu) return createUnsupported(canvas, ctx);
    const fluid = createFluidInstance(canvas, gpu, config, ctx, { opening: false });
    inst = createAudioFluidInstance({ canvas, config, ctx, fluid, createSession: createAudioSession, deps: browserAudioDeps() });
    return inst;
  },
};
