// One microphone for several visualizations (specs/010-studio-library-wiki/contracts/studio-stage.md §4). A visualization
// makes an audio controller of its own, unless it is given one as ctx.audio. The Studio gives each of its visualizations
// the same one, so a change does not ask for the microphone again; Random does that for those it shows.
import { createAudioController } from "./audioController.js";
import { SOUND_GATE_DB } from "./features.js";

const NOTHING = { frames: [], demo: false };

/**
 * The controller as one of Random's visualizations sees it: it gets the frames Random took for all, and may start and stop
 * the microphone, but has no say over playing, the softest sound or the session's life.
 * @param {object} controller
 * @param {{ takeFrames: () => object, speaks: () => boolean }} o `speaks`: whether its levels are the ones to show
 */
export const guestAudio = (controller, { takeFrames, speaks }) => ({
  takeFrames,
  endFrame() {},
  reset() {},
  setPlaying() {},
  destroy() {},
  action: (id) => controller.action(id),
  report: (r) => speaks() && controller.report(r),
  onSourceChange: (fn) => controller.onSourceChange(fn),
  get active() {
    return controller.active;
  },
  get session() {
    return controller.session;
  },
});

/** @param {{ createController?: (o: { ctx: object }) => object }} [o] audioController.createAudioController, or a fake */
export function createSharedAudio({ createController = createAudioController } = {}) {
  let controller = null;
  let present = null; // { ctx, off: Set }: the visualization that has it now
  let message = null; // what the controller shows over the picture, for the next one

  // The controller is made once, so it gets a context that passes on to the one of the present visualization.
  const relay = {
    reportDetails: (details, slot) => present?.ctx.reportDetails?.(details, slot),
    reportNotice: (text) => present?.ctx.reportNotice(text),
    showMessage(m) {
      message = m;
      present?.ctx.showMessage(m);
    },
    clearMessage() {
      message = null;
      present?.ctx.clearMessage();
    },
    requestPlay: () => present?.ctx.requestPlay(),
  };

  function leave(mine) {
    if (present !== mine) return;
    for (const off of mine.off) off();
    present = null;
  }

  return {
    /**
     * Gives the microphone to a visualization, and takes it from the one before.
     * @param {object} ctx its module context
     * @returns what it gets as ctx.audio. Its destroy() only gives the microphone back.
     */
    attach(ctx) {
      if (present) leave(present);
      const mine = { ctx, off: new Set() };
      present = mine;
      if (controller) {
        controller.setSoundGate(SOUND_GATE_DB);
        controller.report();
        if (message) ctx.showMessage(message);
      } else controller = createController({ ctx: relay });
      const own = controller;
      const has = () => present === mine;
      return {
        takeFrames: (values, seed) => (has() ? own.takeFrames(values, seed) : NOTHING),
        endFrame: () => has() && own.endFrame(),
        reset: () => has() && own.reset(),
        action: (id) => has() && own.action(id),
        report: (r) => has() && own.report(r),
        setPlaying: (playing) => has() && own.setPlaying(playing),
        setSoundGate: (db) => has() && own.setSoundGate(db),
        onSourceChange(fn) {
          const off = own.onSourceChange(fn);
          mine.off.add(off);
          return () => {
            mine.off.delete(off);
            off();
          };
        },
        get active() {
          return own.active;
        },
        get session() {
          return own.session;
        },
        destroy: () => leave(mine),
      };
    },
    /** Ends the session: the Studio is left. */
    destroy() {
      if (present) leave(present);
      message = null;
      controller?.destroy();
      controller = null;
    },
    /** Whether a microphone listens. */
    get active() {
      return controller?.active ?? false;
    },
  };
}
