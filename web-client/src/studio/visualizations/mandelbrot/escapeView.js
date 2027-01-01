// Shared renderer and interaction for the Mandelbrot and Julia modules.
//
// The canvas never shows two views at once (FR-030, research.md R14):
// 1. Every view change draws the most recent finished picture, scaled and
//    shifted to the new view, in one draw.
// 2. A quarter-resolution pass computes the whole view and replaces it in one draw.
// 3. Once the view has been still for SETTLE_MS, a full-resolution pass is
//    assembled off-screen and swapped in with one draw.
// With `live`, for the version that sound moves, each change is drawn within its frame instead (drawLive).
//
// The passes and pictures come from one of two back ends with the same shape (runPass, keep, show, destroy): the
// graphics card's (escapeGpu.js: perturbation in GLSL; specs/006-sync-audio-visual/contracts/fractals-webgl2.md §1)
// when WebGL 2 is there, otherwise the processor's (escapeCpu.js: the kernel in the worker pool), exactly as before.
import { createEscapeCpu } from "./escapeCpu.js";
import { createEscapeGpu } from "./escapeGpu.js";
import { createPace } from "./pace.js";
import { openGpu } from "../_shared/gpu/index.js";

export const MAX_ZOOM = 1e13;
export const SETTLE_MS = 150;
export const PREVIEW_FACTOR = 4;
/** A live picture that takes longer than this was not ready for the next frame. */
const LATE_MS = 14;

export function validateView(view, defaults) {
  const replaced = [];
  const out = { ...defaults };
  for (const k of ["cx", "cy", "zoom"]) {
    if (typeof view?.[k] === "number" && Number.isFinite(view[k])) out[k] = view[k];
    else if (view && k in view) replaced.push({ key: `view.${k}`, given: view[k], used: defaults[k] });
  }
  if (out.zoom < 0.5) out.zoom = 0.5;
  if (out.zoom > MAX_ZOOM) out.zoom = MAX_ZOOM;
  return { value: out, replaced };
}

/**
 * Creates an escape-time instance. getC(values) returns null (Mandelbrot) or [re, im] (Julia). `live`: the settings change
 * with every frame, so each change is drawn within its frame, if there is a graphics card.
 */
export function createEscapeInstance(canvas, config, ctx, { getC, span = 3, onShiftClick, live = false }) {
  let cfg = config;
  let view = { ...config.view };
  let drag = null;
  let atLimit = view.zoom >= MAX_ZOOM;
  let destroyed = false;

  // Every change of view or settings bumps the version. A pass remembers the
  // version and geometry it was computed for.
  let version = 0;
  // The picture currently used as the source for the screen:
  // { source, x0, y0, dx, version, full } (x0/y0: world coords of its top-left pixel).
  let best = null;

  let previewTasks = null; // running quarter-resolution pass
  let previewWanted = false; // view changed while it ran
  let fullTasks = null; // running full-resolution pass
  let frame = null;
  let settleTimer = null;

  const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb) => setTimeout(cb, 0);
  const caf = typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : clearTimeout;

  const values = () => cfg.values;
  const gpu = openGpu(canvas, { need: ["webgl2"], ctx });
  const backend = gpu
    ? createEscapeGpu(canvas, gpu, ctx, {
        values,
        hooks: {
          // The pictures went with the context; the passes were cancelled. Draw again once it is back.
          lost: () => {
            best = null;
            cancelFull();
            previewTasks = null;
            previewWanted = false;
          },
          restored: () => !destroyed && renderNow(),
        },
      })
    : createEscapeCpu(canvas, ctx, { values });
  const pace = live && gpu ? createPace() : null;

  function geometry() {
    const { width: w, height: h } = canvas;
    const dx = span / view.zoom / Math.min(w, h);
    return { w, h, dx, x0: view.cx - (w / 2) * dx, y0: view.cy + (h / 2) * dx };
  }

  // --- Drawing ---

  /** Draws the best finished picture mapped onto the current view, in one draw. */
  function drawPreview() {
    backend.show(best, geometry());
  }

  // --- Passes ---

  /**
   * Computes the whole current view at 1/factor resolution. Resolves with a picture record, or rejects if cancelled.
   */
  const runPass = (factor, onChunk) => backend.runPass(passGeometry(factor), onChunk);

  function passGeometry(factor) {
    const cur = geometry();
    const { iterations, smooth } = cfg.values;
    return {
      x0: cur.x0,
      y0: cur.y0,
      dx: cur.dx * factor,
      pw: Math.ceil(cur.w / factor),
      ph: Math.ceil(cur.h / factor),
      maxIter: iterations,
      smooth,
      juliaC: getC(cfg.values),
      full: factor === 1,
    };
  }

  /** Whether the card has finished the last live picture, and can take the next. */
  function isFree() {
    const ms = backend.working();
    if (ms > LATE_MS) pace.late();
    return ms === 0;
  }

  /**
   * With `live`: the present settings and view, whole, in one draw. A card that is too slow for that gets fewer samples.
   * When nothing follows (the sound pauses), the sharp picture comes after SETTLE_MS as it does for the others.
   */
  function drawLive() {
    version++;
    cancelFull();
    previewWanted = false;
    if (frame !== null) caf(frame);
    frame = null;
    if (isFree()) {
      pace.good();
      const { factor } = pace;
      const pic = backend.drawNow(passGeometry(factor));
      if (pic) accept(pic, version, factor === 1);
    }
    drawPreview();
    if (!(best?.full && best.version === version)) settle();
  }

  /** Makes `pic` (computed for version v) the screen source if nothing newer is shown. */
  function accept(pic, v, full) {
    if (best && (v < best.version || (v === best.version && best.full && !full))) return false;
    best = { source: backend.keep(pic, full), x0: pic.x0, y0: pic.y0, dx: pic.dx, version: v, full };
    return true;
  }

  function startPreview(then) {
    if (previewTasks) {
      previewWanted = true;
      return;
    }
    previewWanted = false;
    const v = version;
    const pass = runPass(PREVIEW_FACTOR);
    previewTasks = pass;
    pass.promise.then(
      (pic) => {
        previewTasks = null;
        if (destroyed) return;
        if (accept(pic, v, false)) drawPreview();
        if (previewWanted) schedulePreview();
        else if (then && v === version) then();
      },
      () => {
        if (previewTasks === pass) previewTasks = null;
      }
    );
  }

  function startFull() {
    cancelFull();
    const v = version;
    const pass = runPass(1, (p) => p < 1 && ctx.reportProgress(p));
    fullTasks = pass;
    pass.promise.then(
      (pic) => {
        if (fullTasks !== pass) return;
        fullTasks = null;
        if (destroyed || v !== version) return;
        if (accept(pic, v, true)) drawPreview();
        ctx.reportProgress(1);
      },
      () => {
        if (fullTasks === pass) fullTasks = null;
      }
    );
  }

  function cancelFull() {
    if (fullTasks) fullTasks.cancel();
    fullTasks = null;
    clearTimeout(settleTimer);
    settleTimer = null;
  }

  function schedulePreview() {
    if (frame !== null) return;
    frame = raf(() => {
      frame = null;
      if (!destroyed) startPreview();
    });
  }

  function reportZoom() {
    ctx.reportStats({ zoom: `${view.zoom.toPrecision(3)}×` });
  }

  /** A view change from a continuous input (pinch, wheel, drag, keys, buttons). */
  function viewChanged() {
    if (pace) {
      drawLive();
      reportZoom();
      return;
    }
    version++;
    cancelFull();
    drawPreview();
    reportZoom();
    schedulePreview();
    settle();
  }

  /** The sharp picture, once nothing has changed for a moment. */
  function settle() {
    settleTimer = setTimeout(() => {
      settleTimer = null;
      if (!destroyed) startFull();
    }, SETTLE_MS);
  }

  /** A one-off change (create, double-click, settings, resize): both passes now. */
  function renderNow() {
    version++;
    cancelFull();
    if (frame !== null) caf(frame);
    frame = null;
    drawPreview();
    reportZoom();
    if (previewTasks) {
      // Let the running preview finish (it is short); then preview + full for this version.
      previewWanted = false;
      const v = version;
      previewTasks.promise.then(
        () => v === version && !destroyed && startPreview(startFull),
        () => v === version && !destroyed && startPreview(startFull)
      );
      return;
    }
    startPreview(startFull);
  }

  // --- View changes ---

  function setView(v, { silent = false } = {}) {
    view = v;
    if (view.zoom >= MAX_ZOOM) {
      view.zoom = MAX_ZOOM;
      if (!atLimit) ctx.reportNotice("Zoom limit reached: past this point the numbers lose precision.");
      atLimit = true;
    } else {
      atLimit = false;
    }
    if (!silent) ctx.setView({ ...view });
  }

  function zoomAt(px, py, factor, { now = false } = {}) {
    const { w, h, dx } = geometry();
    const wx = view.cx + (px - w / 2) * dx;
    const wy = view.cy - (py - h / 2) * dx;
    const zoom = Math.max(0.5, Math.min(MAX_ZOOM, view.zoom * factor));
    const ndx = span / zoom / Math.min(w, h);
    setView({ cx: wx - (px - w / 2) * ndx, cy: wy + (py - h / 2) * ndx, zoom });
    if (now) renderNow();
    else viewChanged();
  }

  function dragView(ev) {
    const { dx } = geometry();
    return { cx: drag.cx - (ev.x - drag.x) * dx, cy: drag.cy + (ev.y - drag.y) * dx, zoom: view.zoom };
  }

  function finishDrag(ev) {
    if (drag.moved) {
      setView(dragView(ev));
      viewChanged();
    }
    drag = null;
  }

  /**
   * A step of an animated sweep: keep the last sharp picture on screen (mapped
   * onto the new view if the view moved) and swap in the new sharp picture in
   * one draw. No blurry preview in between, so a sweep doesn't flicker.
   */
  function sweepStep() {
    version++;
    cancelFull();
    if (frame !== null) caf(frame);
    frame = null;
    previewWanted = false;
    drawPreview();
    reportZoom();
    startFull();
  }

  renderNow();

  return {
    // "gpu" makes the viewer give a restart a fresh canvas: a canvas with a WebGL context cannot become a 2D one.
    path: gpu ? "gpu" : undefined,
    update(c, _changed, meta) {
      cfg = c;
      if (c.view) {
        view = { ...c.view };
        atLimit = view.zoom >= MAX_ZOOM;
      }
      // The old picture stays on screen until the new settings' preview replaces it.
      if (meta?.sweep && pace) drawLive();
      else if (meta?.sweep && best) sweepStep();
      else renderNow();
    },
    /** True until the sharp picture for the current settings is on screen. */
    isBusy: () => Boolean(previewTasks || fullTasks || settleTimer !== null || frame !== null),
    /** Whether a change would be drawn now: with `live` that is long before the sharp picture is there. */
    ...(pace ? { isFree } : {}),
    resize: renderNow,
    destroy() {
      destroyed = true;
      cancelFull();
      if (frame !== null) caf(frame);
      frame = null;
      previewTasks?.cancel();
      previewTasks = null;
      backend.destroy();
    },
    pointer(ev) {
      const { dx } = geometry();
      if (ev.type === "down" && ev.button === 0) {
        if (ev.shiftKey && onShiftClick) {
          const { w, h } = geometry();
          onShiftClick(view.cx + (ev.x - w / 2) * dx, view.cy - (ev.y - h / 2) * dx);
          return;
        }
        if (drag) {
          // A second pointer: this is the start of a pinch, not a drag.
          drag = null;
          return;
        }
        drag = { x: ev.x, y: ev.y, cx: view.cx, cy: view.cy, moved: false };
      } else if (ev.type === "move" && drag) {
        if (Math.abs(ev.x - drag.x) + Math.abs(ev.y - drag.y) > 2) drag.moved = true;
        if (!drag.moved) return;
        // Follow the pointer live; the view is reported to the shell on release.
        setView(dragView(ev), { silent: true });
        viewChanged();
      } else if (ev.type === "up" && drag) {
        if (ev.cancelDrag) {
          // A second finger went down: put the view back where the drag started.
          if (drag.moved) {
            setView({ cx: drag.cx, cy: drag.cy, zoom: view.zoom }, { silent: true });
            viewChanged();
          }
          drag = null;
        } else finishDrag(ev);
      } else if (ev.type === "leave" && drag) {
        finishDrag(ev);
      } else if (ev.type === "dblclick") {
        zoomAt(ev.x, ev.y, 2, { now: true });
      } else if (ev.type === "pinch") {
        if (Number.isFinite(ev.scale) && ev.scale > 0) zoomAt(ev.x, ev.y, ev.scale);
      } else if (ev.type === "wheel") {
        // Trackpad pinch arrives as ctrl + wheel with small deltas: zoom faster.
        const rate = ev.ctrlKey ? 0.02 : 0.0015;
        zoomAt(ev.x, ev.y, Math.exp(-ev.deltaY * rate));
      } else if (ev.type === "key") {
        const { w, h } = geometry();
        const step = 0.1 * Math.min(w, h) * dx;
        const k = ev.key;
        if (k === "+" || k === "=") zoomAt(w / 2, h / 2, 1.5);
        else if (k === "-" || k === "_") zoomAt(w / 2, h / 2, 1 / 1.5);
        else if (k.startsWith("Arrow")) {
          const v = { ...view };
          if (k === "ArrowLeft") v.cx -= step;
          if (k === "ArrowRight") v.cx += step;
          if (k === "ArrowUp") v.cy += step;
          if (k === "ArrowDown") v.cy -= step;
          setView(v);
          viewChanged();
        } else return false;
        return true;
      }
    },
    __debug: gpu ? { gpu, stats: backend.debug.stats, pace } : undefined,
  };
}
