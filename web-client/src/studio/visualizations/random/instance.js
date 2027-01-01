// The Random host (specs/007-kaleidoscope-random/contracts/random-module.md, specs/010-studio-library-wiki/contracts/
// studio-stage.md §5). It runs one visualization with sound at a time on a canvas of its own and copies it onto the visible
// canvas, so full screen, recording and the microphone carry on when the visualization changes. Each one gets its default
// settings and stays for 3 to 5 minutes of playing time. The next one is loaded while the present one plays.
import { createModuleContext } from "../../core/moduleContext.js";
import { defaultsOf } from "../../core/knobs.js";
import { createQualityGovernor } from "../../core/qualityGovernor.js";
import { guestAudio } from "../../audio/sharedAudio.js";
import { actionForKey } from "../../audio/soundDrive.js";

export const MIN_STAY_MS = 3 * 60 * 1000;
export const MAX_STAY_MS = 5 * 60 * 1000;
export const FADE_MS = 1500;
/** The next one is not loaded before the present one has played this long: the first picture comes first. */
export const LOAD_AFTER_MS = 5000;
/** One that needs sound goes this long after the microphone was stopped. */
export const SILENT_MS = 10000;
/** When nothing else is loaded yet, the same one stays this much longer. */
export const LONGER_MS = 60000;
/** After one could not be loaded (no network), the next try waits this long. */
export const RETRY_MS = 15000;
/** A longer gap between two frames is a pause or a hidden tab: only this much of it counts as playing time. */
const MAX_FRAME_MS = 1000;
/** Slower than this per frame (about 25 fps), two visualizations at once would stutter: change without a fade. */
const SLOW_FRAME_MS = 40;
const NO_FRAMES = { frames: [], demo: false };
/** On a slow device one draws this much smaller, unless it says otherwise (quality.scale) or does so by itself (`paced`). */
const SLOW_SCALE = 0.6;
const MIN_PIXELS = 160;

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas the visible canvas
 * @param {object} o.config the studio config
 * @param {object} o.ctx the module context
 * @param {object} o.controller the one audio controller every visualization shares
 * @param {object} o.loader what to choose from (loader.js createLoader); one should be loaded already
 * @param {string[]} [o.onPicture] those that the catalog's picture shows side by side
 * @param {() => number} o.rng [0, 1): the order and the lengths
 * @param {() => number} [o.now] milliseconds
 * @param {number} [o.minStay] shortest and longest stay, in milliseconds (tests shorten them)
 * @param {number} [o.maxStay]
 * @returns the instance, or null when none of the visualizations can run here
 */
export function createRandomInstance({ canvas, config, ctx, controller, loader, onPicture = [], rng, now = () => performance.now(), minStay = MIN_STAY_MS, maxStay = MAX_STAY_MS }) {
  const g = canvas.getContext("2d");
  const usable = new Set(loader.items); // those that failed to start are taken out
  let current = null; // { item, module, canvas, handle, inst, scale, governor }
  let next = null; // the item chosen to follow; it may still be loading
  let untilLook = 0; // how long until the next one may be chosen and loaded
  let silentMs = 0; // how long one that needs sound has had none
  let leaving = null; // the one fading out
  let fadeMs = 0;
  let played = 0;
  let stay = 0;
  let last = null;
  let frameMs = 16;
  let batch = NO_FRAMES;
  let gaveUp = false;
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

  /** Gives a visualization's canvas its size: that of the visible one, or smaller on a slow device. */
  function fit(child) {
    const s = child.scale;
    child.canvas.width = s < 1 ? Math.max(MIN_PIXELS, Math.round(canvas.width * s)) : canvas.width;
    child.canvas.height = s < 1 ? Math.max(MIN_PIXELS, Math.round(canvas.height * s)) : canvas.height;
    if (!child.inst) return;
    child.handle.ctx.dpr = ctx.dpr * s;
    child.inst.resize(child.canvas.width, child.canvas.height);
    child.inst.render(); // a new size clears a canvas, and a paused picture must not go blank
  }

  /** Starts a loaded visualization with its default settings, or returns null if it cannot run here. */
  function open(item) {
    const module = loader.get(item);
    const el = document.createElement("canvas");
    const child = { item, module, canvas: el, handle: null, inst: null, live: false, broken: false, scale: 1, governor: null };
    fit(child);
    if (!item.paced) {
      const slow = module.quality?.scale?.low ?? SLOW_SCALE;
      child.governor = createQualityGovernor({
        onLevel(level) {
          child.scale = level === "low" ? slow : 1;
          fit(child);
        },
      });
    }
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
    child.handle.ctx.audio = guestAudio(controller, { takeFrames: () => batch, speaks: () => child === current });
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

  /** What may follow: not the one showing, and the fluid only while something listens. */
  const choices = () => [...usable].filter((item) => item !== current?.item && (!item.needsSound || controller.active));
  const oneOf = (list) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))] ?? null;

  /** Another visualization, started: `wanted` if it is loaded, else one that is; null when there is none. */
  function openAnother(wanted = next) {
    for (;;) {
      const loaded = choices().filter((item) => loader.get(item));
      if (!loaded.length) return null;
      const item = loaded.includes(wanted) ? wanted : oneOf(loaded);
      const child = open(item);
      if (child) return child;
      usable.delete(item);
    }
  }

  /** Chooses the one that follows, and loads it. One that cannot be loaded (no network) is left for another time. */
  function lookAhead() {
    const item = oneOf(choices());
    next = item;
    untilLook = RETRY_MS;
    if (!item || loader.get(item)) return;
    loader.load(item).catch((err) => {
      console.warn(`Random: ${item.id} could not be loaded.`, err);
      if (next !== item) return;
      next = null;
      untilLook = RETRY_MS;
    });
  }

  function show(child) {
    current = child;
    next = null;
    untilLook = LOAD_AFTER_MS;
    silentMs = 0;
    played = 0;
    stay = minStay + rng() * (maxStay - minStay);
    ctx.reportStats({ nowShowing: child.module.name });
  }

  function change({ fade }) {
    drop(leaving);
    leaving = null;
    const child = openAnother();
    if (!child) {
      // Nothing else is loaded, or runs here: the same one stays.
      stay = played + LONGER_MS;
      silentMs = 0;
      return;
    }
    if (fade) {
      leaving = current;
      fadeMs = 0;
    } else drop(current);
    show(child);
  }

  /** The visualization showing broke (its graphics context is gone): the same one again, or another. */
  function repair() {
    const { item } = current;
    const before = { played, stay, next };
    drop(current);
    const again = open(item);
    if (again) {
      show(again);
      ({ played, stay, next } = before);
      return;
    }
    usable.delete(item);
    current = null;
    if (!begin()) untilLook = 0; // render() shows another as soon as one is loaded
  }

  function paint(child, alpha) {
    g.globalAlpha = alpha;
    g.drawImage(child.canvas, 0, 0, canvas.width, canvas.height);
    g.globalAlpha = 1;
  }

  /** The first one, or the first after all the others failed. */
  function begin() {
    const child = openAnother(next ?? loader.first);
    if (!child) return false;
    show(child);
    // Something to see before the first step, when motion starts paused.
    child.inst.render();
    paint(child, 1);
    return true;
  }

  /** While nothing shows, because those loaded until now do not run here. */
  function wait() {
    if (next && !loader.get(next)) return; // it is loading
    if (begin()) return;
    if (choices().length) {
      if (untilLook <= 0) lookAhead();
    } else if (!gaveUp) {
      gaveUp = true;
      ctx.requestRestart({ forceProcessor: true }); // none runs here: the message instead
    }
  }

  // The catalog picture shows some of them, side by side in slanted strips.
  if (config.values.demo) {
    const all = onPicture.map((id) => loader.items.find((item) => item.id === id)).filter((item) => item && loader.get(item)).map(open).filter(Boolean);
    if (!all.length) return null;
    function paintAll() {
      const { width: w, height: h } = canvas;
      const lean = w * 0.06;
      all.forEach((child, i) => {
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
    }
    return {
      path: "processor",
      step() {
        batch = controller.takeFrames(config.values, config.seed);
        for (const child of all) child.inst.step();
        controller.endFrame();
      },
      render() {
        for (const child of all) child.inst.render();
        paintAll();
      },
      /** The Julia set is finished a moment after the last frame: then it is taken over once more. */
      isBusy() {
        if (all.some((child) => child.inst.isBusy?.())) return true;
        paintAll();
        return false;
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

  if (!begin()) lookAhead();
  if (!current && !next) return null;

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
      untilLook -= passed;
      if (!current) {
        wait();
        controller.endFrame();
        return;
      }
      played += passed;
      if (leaving) current.governor?.reset(); // two at once say nothing about one
      else current.governor?.frame(t);
      if (!next && untilLook <= 0) lookAhead();
      silentMs = current.item.needsSound && !controller.active ? silentMs + passed : 0;
      if (leaving) {
        fadeMs += passed;
        if (fadeMs >= FADE_MS || leaving.broken) {
          drop(leaving);
          leaving = null;
        }
      }
      if (current?.broken) repair();
      if (current && (played >= stay || silentMs >= SILENT_MS)) change({ fade: frameMs <= SLOW_FRAME_MS });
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
    resize() {
      for (const child of [leaving, current]) {
        if (!child) continue;
        fit(child);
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
        const id = actionForKey(ev);
        if (!id) return false;
        controller.action(id);
        return true;
      }
      if (!current) return undefined;
      const [sx, sy] = [current.canvas.width / canvas.width, current.canvas.height / canvas.height];
      return current.inst.pointer?.(sx === 1 && sy === 1 ? ev : { ...ev, x: ev.x * sx, y: ev.y * sy });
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
      get next() {
        return next;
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
