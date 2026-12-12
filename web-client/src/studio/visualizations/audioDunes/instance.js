// The "Audio-reactive dunes" instance (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §8): the voice
// flies the camera over the dunes. The session, the actions, the messages and the two panels belong to the shared
// audio controller (audio/audioController.js, research R29), as for the audio-reactive fluid; this file keeps the
// dunes' own parts: the mapping from feature frames to the drive, the camera, the motes and the renderer. The
// renderer and the controller are passed in, so this runs in jsdom tests with fakes.
import * as C from "./config.js";
import { createCamera, CALM_DRIVE } from "./camera.js";
import { createMotes } from "./motes.js";
import { createDunesMapping } from "./mapping.js";

const READOUT_EVERY = 30; // renders between readouts: about twice a second at 60 fps
const KEYS = { m: "mic", s: "stop", d: "download" };

/**
 * @param {object} o
 * @param {object} o.config the studio config ({ values, seed })
 * @param {object} o.ctx the module context
 * @param {object} o.renderer the passes (renderer.js): step, render, setPalette, resize, reset, destroy, counts, view
 * @param {object} o.controller the audio controller (audio/audioController.js)
 * @param {object} [o.gpu] the toolkit, disposed with the instance
 */
export function createDunesInstance({ config, ctx, renderer, controller, gpu = null }) {
  let cfg = config;
  const seed = cfg.seed ?? 0;
  const mapping = createDunesMapping();
  const camera = createCamera(C, seed);
  let motes = createMotes(renderer.counts, seed, renderer.view);
  let drive = CALM_DRIVE;
  let renders = 0;
  let destroyed = false;
  // A new or ended source starts the level following afresh: no held levels or peaks from the last one.
  const stopListening = controller.onSourceChange(() => mapping.reset());

  const inst = {
    path: "gpu",
    /** The graphics context was lost and not restored within 3 s: start again without it (the unsupported picture). */
    handleUnrecovered() {
      ctx.requestRestart({ forceProcessor: true });
    },
    step() {
      // The first step of an animation frame pumps the analysis and takes the frames due (or a demonstration frame);
      // later steps in the same frame get none.
      controller.pump();
      const { frames } = controller.takeFrames(cfg.values, cfg.seed);
      drive = mapping.step(frames);
      camera.advance(drive, C.DT);
      motes.step(camera, ctx.rng, C.DT);
      renderer.step(camera, drive);
    },
    render() {
      controller.pump(); // for a frame with no step (speed below 1×); does nothing if a step pumped
      renderer.render(camera, motes);
      if (++renders % READOUT_EVERY === 0) controller.report({ levels: mapping.levels });
      controller.endFrame();
    },
    update(c, changed = []) {
      cfg = c;
      if (changed.includes("palette")) renderer.setPalette(ctx.palette(c.values.palette));
    },
    /** Back to the start of the flight: camera, particles, motes and level following. The audio session is untouched. */
    reset() {
      camera.reset();
      renderer.reset();
      motes.reset();
      mapping.reset();
      controller.reset();
      drive = CALM_DRIVE;
    },
    resize(w, h) {
      renderer.resize(w, h, ctx.dpr);
      motes = createMotes(renderer.counts, seed, renderer.view);
    },
    /** There is no Quality choice. */
    setQuality() {},
    action: (id) => controller.action(id),
    /** The visitor's Play and Pause (not the hidden-tab pause): listening follows them. */
    setPlaying: (playing) => controller.setPlaying(playing),
    /** M, S and D run the actions; nothing else (drags do nothing). */
    pointer(ev) {
      if (ev?.type !== "key") return false;
      const id = KEYS[String(ev.key ?? "").toLowerCase()];
      if (!id) return false;
      controller.action(id);
      return true;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopListening();
      controller.destroy();
      renderer.destroy();
      gpu?.dispose();
    },
  };
  if (import.meta.env.MODE !== "production") {
    inst.__debug = {
      gpu,
      renderer: renderer.debug,
      camera,
      mapping,
      controller,
      get motes() {
        return motes;
      },
      get drive() {
        return drive;
      },
      get session() {
        return controller.session;
      },
    };
  }
  return inst;
}
