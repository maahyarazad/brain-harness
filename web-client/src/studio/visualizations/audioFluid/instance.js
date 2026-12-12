// The "Audio-reactive fluid" instance (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §4): the
// fluid simulation, driven by the microphone: it reacts to voice only. With no source, or when nothing is said,
// nothing is added, so the fluid settles and empties. (The demonstration pulse runs only for the catalog
// picture, through the hidden `demo` setting.)
//
// Since 2026-12-12 the session, the actions, the messages and the two panels belong to the shared audio
// controller (audio/audioController.js, research R29); this file keeps what is the fluid's: the mapping from
// feature frames to splats, the fixed fluid values and the palette colours. The fluid and the controller are
// passed in, so this runs in jsdom tests with fakes.
import { createMapping } from "./mapping.js";
import { lutColorAt, strokeColor } from "../fluid/kernel.js";
import { VIVID_PALETTES } from "../../core/palettes.js";

export const DEMO_STRENGTH = 0.4;
const READOUT_EVERY = 30; // renders between readouts: about twice a second at 60 fps, slow enough to read
const KEYS = { m: "mic", s: "stop", d: "download" };
/**
 * The fluid's own settings, fixed (the visualization offers only the palette): motion and ink fade within a
 * couple of seconds, so the picture is still and empty soon after the voice stops.
 */
export const FLUID_VALUES = { curl: 25, velocityDissipation: 0.6, densityDissipation: 1.2, splatRadius: 0.25 };
/** The config the fluid sees: the fixed fluid values plus the studio's (palette, …). */
export const withFluidValues = (config) => ({ ...config, values: { ...FLUID_VALUES, ...config.values } });

/**
 * Palette position → colour for new ink. The mapping takes colours from 25%–95% of a palette (skipping the
 * near-black start of the studio's usual palettes); the vivid palettes have no dark end, so that range is
 * spread over the whole palette and every one of their five colours is used.
 */
export function colorAtFor(name, lut) {
  const at = lutColorAt(lut);
  if (!VIVID_PALETTES.has(name)) return at;
  return (t) => at(Math.min(1, Math.max(0, (t - 0.25) / 0.7)));
}

/**
 * @param {object} o
 * @param {object} o.config the studio config ({ values, seed })
 * @param {object} o.ctx the module context
 * @param {object} o.fluid a fluid instance made with { opening: false } (step, render, inject, update, reset, resize, setQuality, pointer, destroy)
 * @param {object} o.controller the audio controller (audio/audioController.js), on the fluid's GL context
 */
export function createAudioFluidInstance({ config, ctx, fluid, controller }) {
  let cfg = config;
  let colorAt = colorAtFor(cfg.values.palette, ctx.palette(cfg.values.palette));
  const mapping = createMapping();
  let renders = 0;
  // A new or ended source starts the level following afresh: no held levels or peaks from the last one.
  const stopListening = controller.onSourceChange(() => mapping.reset());

  return {
    path: "gpu",
    handleUnrecovered: () => fluid.handleUnrecovered?.(),
    step() {
      // The first step of an animation frame pumps the analysis and takes the frames due; later steps in the same
      // frame (speed > 1×) get none.
      controller.pump();
      const { frames, demo } = controller.takeFrames(cfg.values, cfg.seed);
      const splats = mapping.step(frames, cfg.values, ctx.rng, { strength: demo ? DEMO_STRENGTH : 1, colorAt, strokeColor });
      if (splats.length) fluid.inject(splats);
      fluid.step();
    },
    render() {
      fluid.render();
      controller.pump(); // for a frame with no step (speed below 1×); does nothing if a step pumped
      if (++renders % READOUT_EVERY === 0) controller.report({ levels: mapping.levels });
      controller.endFrame();
    },
    update(c, changed = [], meta) {
      cfg = c;
      if (changed.includes("palette")) colorAt = colorAtFor(c.values.palette, ctx.palette(c.values.palette));
      fluid.update(withFluidValues(c), changed, meta);
    },
    reset() {
      fluid.reset();
      mapping.reset();
      controller.reset();
    },
    resize(...args) {
      fluid.resize(...args);
    },
    setQuality(level) {
      fluid.setQuality(level);
    },
    action: (id) => controller.action(id),
    /** The visitor's Play and Pause (not the hidden-tab pause): listening follows them. */
    setPlaying: (playing) => controller.setPlaying(playing),
    pointer(ev) {
      if (ev.type === "key") {
        const id = KEYS[String(ev.key ?? "").toLowerCase()];
        if (!id) return false;
        controller.action(id);
        return true;
      }
      return fluid.pointer(ev);
    },
    destroy() {
      stopListening();
      controller.destroy();
      fluid.destroy();
    },
    ...(import.meta.env.MODE !== "production"
      ? {
          __debug: {
            get fluid() {
              return fluid.__debug;
            },
            mapping,
            controller,
            get session() {
              return controller.session;
            },
          },
        }
      : {}),
  };
}
