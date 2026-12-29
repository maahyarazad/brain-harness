// The Random host (specs/007-kaleidoscope-random/contracts/random-module.md). It runs one Sync Audio Visual visualization at
// a time on a canvas of its own and copies it onto the visible canvas, so full screen, recording and the microphone
// carry on when the visualization changes. Each one gets its default settings and stays for 3 to 5 minutes of playing time.
import { createModuleContext } from "../../core/moduleContext.js";
import { defaultsOf } from "../../core/knobs.js";

export const MIN_STAY_MS = 3 * 60 * 1000;
export const MAX_STAY_MS = 5 * 60 * 1000;
export const FADE_MS = 1500;
/** A longer gap between two frames is a pause or a hidden tab: only this much of it counts as playing time. */
const MAX_FRAME_MS = 1000;
/** Slower than this per frame (about 25 fps), two visualizations at once would stutter: change without a fade. */
const SLOW_FRAME_MS = 40;
const KEYS = { m: "mic", s: "stop", d: "download" };
const NO_FRAMES = { frames: [], demo: false };

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas the visible canvas
 * @param {object} o.config the studio config
 * @param {object} o.ctx the module context
 * @param {object} o.controller the one audio controller every visualization shares
 * @param {object[]} o.visuals the modules to choose from
 * @param {() => number} o.rng [0, 1): the order and the lengths
 * @param {() => number} [o.now] milliseconds
 * @param {number} [o.minStay] shortest and longest stay, in milliseconds (tests shorten them)
 * @param {number} [o.maxStay]
 * @returns the instance, or null when none of the visualizations can run here
 */
export function createRandomInstance({ canvas, config, ctx, controller, visuals, rng, now = () => performance.now(), minStay = MIN_STAY_MS, maxStay = MAX_STAY_MS }) {
  const g = canvas.getContext("2d");
  const usable = new Set(visuals); // those that failed to start are taken out
  let current = null; // { module, canvas, handle, inst }
  let leaving = null; // the one fading out
  let fadeMs = 0;
  let played = 0;
  let stay = 0;
  let last = null;
  let frameMs = 16;
  let batch = NO_FRAMES;
  let destroyed = false;

  function drop(child) {
    if (!child) return;
    child.live = false;
    try {
      child.inst?.destroy();
    } catch (err) {
      console.error(err);
    }
    child.handle.dispose();
  }

  /** The controller as one visualization sees it: the shared frames, and no say over the microphone's life. */
  const audioFor = (child) => ({
    takeFrames: () => batch,
    endFrame() {},
    reset() {},
    setPlaying() {},
    destroy() {},
    action: (id) => controller.action(id),
    report: (r) => child === current && controller.report(r),
    onSourceChange: (fn) => controller.onSourceChange(fn),
    get active() {
      return controller.active;
    },
    get session() {
      return controller.session;
    },
  });

  /** Starts a visualization with its default settings, or returns null if it cannot run here. */
  function open(module) {
    const el = document.createElement("canvas");
    el.width = canvas.width;
    el.height = canvas.height;
    const child = { module, canvas: el, handle: null, inst: null, live: false, broken: false };
    const cfg = defaultsOf(module);
    child.handle = createModuleContext({
      seed: cfg.seed,
      dpr: ctx.dpr,
      gpuForced: ctx.gpuForced,
      onNotice: (text) => child === current && ctx.reportNotice(text),
      onPlayRequest: () => ctx.requestPlay(),
      // It lost its graphics context: replaced at the next frame, not in the middle of its own call.
      onRestart: () => {
        child.broken = true;
      },
    });
    child.handle.ctx.audio = audioFor(child);
    try {
      child.inst = module.create(el, cfg, child.handle.ctx);
    } catch (err) {
      console.warn(`Random: ${module.name} could not start.`, err);
    }
    if (!child.inst || child.inst.unsupported || child.broken) {
      drop(child);
      return null;
    }
    child.live = true;
    return child;
  }

  /** One of the usable visualizations, not the one showing, started; null when there is no other. */
  function openAnother() {
    for (;;) {
      const choices = [...usable].filter((m) => m !== current?.module);
      if (!choices.length) return null;
      const module = choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))];
      const child = open(module);
      if (child) return child;
      usable.delete(module);
    }
  }

  function show(child) {
    current = child;
    played = 0;
    stay = minStay + rng() * (maxStay - minStay);
    ctx.reportStats({ nowShowing: child.module.name });
  }

  function change({ fade }) {
    drop(leaving);
    leaving = null;
    const next = openAnother();
    if (!next) {
      played = 0; // nothing else runs here: the same one stays
      return;
    }
    if (fade) {
      leaving = current;
      fadeMs = 0;
    } else drop(current);
    show(next);
  }

  /** The visualization showing broke (its graphics context is gone): the same one again, or another. */
  function repair() {
    const { module } = current;
    const { played: p, stay: s } = { played, stay };
    drop(current);
    const again = open(module);
    if (again) {
      show(again);
      played = p;
      stay = s;
      return;
    }
    usable.delete(module);
    const next = openAnother();
    if (next) show(next);
    else {
      current = null;
      ctx.requestRestart({ forceProcessor: true }); // nothing runs any more: the message instead
    }
  }

  function paint(child, alpha) {
    g.globalAlpha = alpha;
    g.drawImage(child.canvas, 0, 0, canvas.width, canvas.height);
    g.globalAlpha = 1;
  }

  // The catalog picture shows them all, side by side in slanted strips.
  if (config.values.demo) {
    const all = visuals.map(open).filter(Boolean);
    if (!all.length) return null;
    return {
      path: "processor",
      step() {
        batch = controller.takeFrames(config.values, config.seed);
        for (const child of all) child.inst.step();
        controller.endFrame();
      },
      render() {
        const { width: w, height: h } = canvas;
        const lean = w * 0.06;
        all.forEach((child, i) => {
          child.inst.render();
          const x = (w * i) / all.length;
          g.save();
          g.beginPath();
          g.moveTo(i ? x + lean : 0, 0);
          g.lineTo(w, 0);
          g.lineTo(w, h);
          g.lineTo(i ? x - lean : 0, h);
          g.closePath();
          g.clip();
          // Its middle, in the middle of its strip.
          g.drawImage(child.canvas, x + w / all.length / 2 - w / 2, 0, w, h);
          g.restore();
        });
      },
      update() {},
      reset() {},
      resize() {},
      setQuality() {},
      action() {},
      setPlaying() {},
      pointer: () => false,
      destroy() {
        all.forEach(drop);
        controller.destroy();
      },
    };
  }

  const first = openAnother();
  if (!first) return null;
  show(first);
  // Something to see before the first step, when motion starts paused.
  first.inst.render();
  paint(first, 1);

  const inst = {
    path: "processor", // the visible canvas is a 2D one; the visualizations' own canvases are the graphics card's
    step() {
      batch = controller.takeFrames(config.values, config.seed);
      leaving?.inst.step();
      current?.inst.step();
      batch = NO_FRAMES;
    },
    render() {
      const t = now();
      const dt = last === null ? 0 : Math.max(0, t - last);
      last = t;
      if (dt > 0 && dt < MAX_FRAME_MS) frameMs += (dt - frameMs) * 0.05;
      const passed = Math.min(dt, MAX_FRAME_MS);
      played += passed;
      if (leaving) {
        fadeMs += passed;
        if (fadeMs >= FADE_MS || leaving.broken) {
          drop(leaving);
          leaving = null;
        }
      }
      if (current?.broken) repair();
      if (current && played >= stay) change({ fade: frameMs <= SLOW_FRAME_MS });
      if (current) {
        if (leaving) {
          leaving.inst.render();
          paint(leaving, 1);
        }
        current.inst.render();
        paint(current, leaving ? Math.min(1, fadeMs / FADE_MS) : 1);
      }
      controller.endFrame();
    },
    update(c) {
      config = c; // there is nothing to set: every visualization keeps its defaults
    },
    /** Restart starts the visualization showing again; its time is not extended. */
    reset() {
      current?.inst.reset();
      controller.reset();
    },
    resize(w, h) {
      for (const child of [leaving, current]) {
        if (!child) continue;
        child.canvas.width = w;
        child.canvas.height = h;
        child.handle.ctx.dpr = ctx.dpr;
        child.inst.resize(w, h);
        child.inst.render(); // a new size clears a canvas, and a paused picture must not go blank
        paint(child, 1);
      }
    },
    setQuality() {},
    action: (id) => controller.action(id),
    setPlaying(playing) {
      last = null; // time spent paused does not count
      controller.setPlaying(playing);
    },
    pointer(ev) {
      if (ev?.type === "key") {
        const id = KEYS[String(ev.key ?? "").toLowerCase()];
        if (!id) return false;
        controller.action(id);
        return true;
      }
      return current?.inst.pointer?.(ev);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      drop(leaving);
      drop(current);
      leaving = current = null;
      controller.destroy();
    },
  };
  if (import.meta.env.MODE !== "production") {
    inst.__debug = {
      controller,
      get current() {
        return current;
      },
      get leaving() {
        return leaving;
      },
      get played() {
        return played;
      },
      get stay() {
        return stay;
      },
    };
  }
  return inst;
}
