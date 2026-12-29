// The kaleidoscope instance (specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md §2), the same for both
// versions: "Kaleidoscope" passes no settings, so everything is at DEFAULTS; "Kaleidoscope custom" passes its knobs.
// The renderer and the controller are passed in, so this runs in jsdom tests with fakes.
import { createKaleidoscopeMapping } from "./mapping.js";
import { lookAt, CYCLE_S } from "./looks.js";
import { createQualityGovernor } from "../../core/qualityGovernor.js";

const STEPS_PER_S = 60;
const TAU = 2 * Math.PI;
const READOUT_EVERY = 30; // renders between readouts: about twice a second at 60 fps
const CLOCK_WRAP_S = 3600; // the embers' clock starts over once an hour, so it keeps its precision
const SLOW_SCALE = 0.6;
const KEYS = { m: "mic", s: "stop", d: "download" };

/** The default version. Kaleidoscope custom's knobs start here, so it opens as the same picture. */
export const DEFAULTS = Object.freeze({
  segments: "4",
  zoom: 1,
  rotation: 0,
  spin: 0,
  speed: 1,
  detail: 1,
  warp: 1,
  palette: "ember",
  saturation: 1,
  contrast: 1,
  sparks: 1,
  bass: 1,
  mid: 1,
  treble: 1,
});

/**
 * @param {object} o
 * @param {object} o.config the studio config ({ values, seed })
 * @param {object} o.ctx the module context
 * @param {object} o.renderer renderer.js
 * @param {object} o.controller the audio controller (audio/audioController.js)
 * @param {object} [o.gpu] the toolkit, disposed with the instance
 * @param {boolean} [o.selfPaced] lower the drawing size by itself on slow devices (the version without a Quality setting)
 * @param {() => number} [o.now] milliseconds
 */
export function createKaleidoscopeInstance({ config, ctx, renderer, controller, gpu = null, selfPaced = false, now = () => performance.now() }) {
  let v = { ...DEFAULTS, ...config.values };
  let lut = ctx.palette(v.palette);
  const mapping = createKaleidoscopeMapping();
  let phase; // where in the cycle, in cycles
  let clock; // seconds, for the embers
  let spun; // degrees turned by Spin
  let voice = mapping.step([]);
  let samples = 1;
  let renders = 0;
  let destroyed = false;
  const governor = selfPaced ? createQualityGovernor({ onLevel: (level) => renderer.setScale(level === "low" ? SLOW_SCALE : 1) }) : null;
  const stopListening = controller.onSourceChange(() => mapping.reset());

  function start() {
    phase = 0.8; // the dark diamond with its sprigs, as the video opens
    clock = 0;
    spun = 0;
  }
  start();

  function draw() {
    renderer.render({
      zoom: v.zoom,
      angle: ((v.rotation + spun) * Math.PI) / 180,
      segments: Number(v.segments),
      clock,
      phase,
      shift: phase * TAU + voice.shift * 0.9,
      warp: v.warp,
      detail: v.detail,
      saturation: v.saturation,
      contrast: v.contrast,
      sparks: v.sparks,
      samples,
      voice: [voice.swell, voice.shift, voice.sparkle],
      look: lookAt(phase),
      lut,
    });
  }

  const inst = {
    path: "gpu",
    step() {
      const { frames } = controller.takeFrames(config.values, config.seed);
      voice = mapping.step(frames, v);
      phase = (phase + v.speed / (CYCLE_S * STEPS_PER_S)) % 1;
      clock = (clock + 1 / STEPS_PER_S) % CLOCK_WRAP_S;
      spun = (spun + v.spin / STEPS_PER_S) % 360;
    },
    render() {
      governor?.frame(now());
      draw();
      if (++renders % READOUT_EVERY === 0) controller.report({ levels: mapping.levels });
      controller.endFrame();
    },
    update(c, changed = []) {
      config = c;
      v = { ...DEFAULTS, ...c.values };
      if (changed.includes("palette")) lut = ctx.palette(v.palette);
      draw(); // a paused picture shows the change too
    },
    /** Back to the start of the cycle. The audio session is untouched. */
    reset() {
      start();
      mapping.reset();
      controller.reset();
    },
    resize(w, h) {
      renderer.resize(w, h);
      draw(); // a new size clears the canvas
    },
    /** Low draws fewer pixels (the shell shrinks the canvas); High smooths every edge with four samples. */
    setQuality(level) {
      samples = level === "high" ? 4 : 1;
      draw();
    },
    action: (id) => controller.action(id),
    /** The visitor's Play and Pause (not the hidden-tab pause): listening follows them. */
    setPlaying: (playing) => controller.setPlaying(playing),
    /** M, S and D run the actions; nothing else. */
    pointer(ev) {
      const id = ev?.type === "key" ? KEYS[String(ev.key ?? "").toLowerCase()] : null;
      if (!id) return false;
      controller.action(id);
      return true;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopListening();
      controller.destroy();
      gpu?.dispose();
    },
  };
  if (config.values.quality === "high") samples = 4;
  gpu?.onRestored?.(draw);
  draw(); // something to see before the first step, when motion starts paused
  if (import.meta.env.MODE !== "production") {
    inst.__debug = {
      gpu,
      renderer,
      mapping,
      controller,
      get state() {
        return { phase, clock, spun, voice };
      },
      setPhase(p) {
        phase = p;
      },
    };
  }
  return inst;
}
