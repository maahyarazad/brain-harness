// The graphics-card path of the Mandelbrot and Julia renderer (specs/006-sync-audio-visual/contracts/fractals-webgl2.md
// §1). escapeView.js keeps the passes, the versions and the interaction; this file computes a pass and shows pictures:
//  - a pass picks a reference point and iterates its orbit in double precision (orbit.js); shaders/escape.frag.glsl
//    then colors every sample by perturbation against it, into a picture texture;
//  - the work goes in bands of rows, one per animation frame, each fenced before the next is sent, and sized by how
//    long the last one took, so no draw keeps the graphics card long enough to stall the page or trip a driver's
//    watchdog, however high the iteration limit;
//  - shaders/present.frag.glsl draws the best picture onto the canvas, scaled and shifted to the current view.
import ESCAPE from "./shaders/escape.frag.glsl?raw";
import PRESENT from "./shaders/present.frag.glsl?raw";
import { chooseReference, referenceOrbit, ORBIT_COLUMNS } from "./orbit.js";
import { BG_RGB } from "../_shared/instance.js";

/** A band's worst case, in sample iterations (samples × iteration limit): its size starts here… */
export const START_BUDGET = 2 ** 22;
/** …halves when a band was not done two frames later, doubles when it was done by the next one, within these. */
export const MIN_BUDGET = 2 ** 16;
export const MAX_BUDGET = 2 ** 28;

const FILL = `uniform vec3 uColor;
varying vec2 vUv;
void main() { gl_FragColor = vec4(uColor, 1.0); }`;

const raf = (cb) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : setTimeout(cb, 16));
const caf = (id) => (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame(id) : clearTimeout(id));

function aborted() {
  const err = new Error("cancelled");
  err.name = "AbortError";
  return err;
}

/**
 * values(): the current settings. hooks.lost() is called when the context is lost (every pass is cancelled first),
 * hooks.restored() when it is back.
 */
export function createEscapeGpu(canvas, gpu, ctx, { values, hooks }) {
  const gl = gpu.gl;
  const constants = `const int ORBIT_COLUMNS = ${ORBIT_COLUMNS};\n`;
  const escape = gpu.program("escape:iterate", constants + ESCAPE, { glsl: 300 });
  const present = gpu.program("escape:present", PRESENT, { glsl: 300 });
  const fill = gpu.program("escape:fill", FILL);
  const background = BG_RGB.map((c) => c / 255);
  const picture = () => gpu.target({ w: 1, h: 1, filter: "linear" });
  // Per kind of pass (the preview, the sharp one): the picture on screen, a spare one to draw the next pass into,
  // and the orbit texture of the pass in progress.
  const kinds = {
    low: { shown: picture(), spare: picture(), orbit: null },
    full: { shown: picture(), spare: picture(), orbit: null },
    live: { shown: picture(), spare: picture(), orbit: null }, // drawNow's
  };
  const queue = []; // passes with bands left to send, previews first
  let inflight = null; // { pass, rows, cost, fence, frames }
  let tick = null;
  let budget = START_BUDGET;
  let now = null; // { fence, sent }: drawNow's last picture, until the card has finished it
  const stats = { passes: 0, bands: 0, largestBand: 0, live: 0 };

  function orbitTexture(kind, a, b) {
    const n = Math.max(a.length, b.length) / 2;
    const rows = Math.ceil(n / ORBIT_COLUMNS);
    const data = new Float32Array(ORBIT_COLUMNS * rows * 4);
    for (let m = 0; m < a.length / 2; m++) {
      data[m * 4] = a[2 * m];
      data[m * 4 + 1] = a[2 * m + 1];
    }
    for (let m = 0; m < b.length / 2; m++) {
      data[m * 4 + 2] = b[2 * m];
      data[m * 4 + 3] = b[2 * m + 1];
    }
    const k = kinds[kind];
    if (!k.orbit) k.orbit = gpu.target({ w: ORBIT_COLUMNS, h: rows, format: "rgba32f", sampled: true });
    else gpu.resize(k.orbit, ORBIT_COLUMNS, rows);
    gpu.upload(k.orbit, data);
    return k.orbit;
  }

  /** Everything a pass draws with, and the picture texture it draws into. */
  function prepare(kind, { x0, y0, dx, pw, ph, maxIter, smooth, juliaC }) {
    const ref = chooseReference({ x0, y0, dx, pw, ph, maxIter, juliaC });
    const a = juliaC ? referenceOrbit(ref.re, ref.im, juliaC[0], juliaC[1], maxIter) : referenceOrbit(0, 0, ref.re, ref.im, maxIter);
    const b = juliaC ? referenceOrbit(0, 0, juliaC[0], juliaC[1], maxIter) : a;
    const target = kinds[kind].spare;
    if (target.w !== pw || target.h !== ph) gpu.resize(target, pw, ph);
    return {
      target,
      uniforms: {
        uOrbit: orbitTexture(kind, a, b),
        uLengthA: { int: a.length / 2 },
        uLengthB: { int: b.length / 2 },
        uJulia: { int: juliaC ? 1 : 0 },
        uRef: [ref.col, ref.row],
        uDx: dx,
        uRefPoint: [ref.re, ref.im],
        uRows: { int: ph },
        uMaxIter: { int: maxIter },
        uSmooth: { int: smooth ? 1 : 0 },
        uPalette: gpu.paletteTexture(ctx.palette(values().palette)),
        uBackground: background,
      },
    };
  }

  function forget() {
    if (now && !gpu.isLost()) gl.deleteSync(now.fence);
    now = null;
  }

  function schedule() {
    if (tick === null) tick = raf(onTick);
  }

  function sendBand(pass) {
    const rows = Math.max(1, Math.min(pass.ph - pass.sent, Math.floor(budget / (pass.pw * pass.maxIter))));
    // Rows from the top: band rows [sent, sent + rows) are GL rows [ph − sent − rows, ph − sent).
    gpu.draw(escape, pass.uniforms, pass.target, { viewport: [0, pass.ph - pass.sent - rows, pass.pw, rows] });
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const cost = rows * pass.pw * pass.maxIter;
    pass.sent += rows;
    inflight = { pass, rows, cost, fence, frames: 0 };
    stats.bands++;
    stats.largestBand = Math.max(stats.largestBand, cost);
  }

  function onTick() {
    tick = null;
    if (gpu.isLost()) return;
    if (inflight) {
      inflight.frames++;
      if (gl.getSyncParameter(inflight.fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
        schedule();
        return;
      }
      gl.deleteSync(inflight.fence);
      const { pass, rows, cost, frames } = inflight;
      inflight = null;
      // Sized by the band's worst case, so a band of samples that escape early is quick and the next one grows.
      if (frames <= 1 && cost >= budget / 2) budget = Math.min(MAX_BUDGET, budget * 2);
      else if (frames > 2) budget = Math.max(MIN_BUDGET, budget / 2);
      if (!pass.cancelled) {
        pass.done += rows;
        pass.onChunk?.(pass.done / pass.ph);
        if (pass.done >= pass.ph) {
          queue.splice(queue.indexOf(pass), 1);
          pass.resolve({ target: pass.target, kind: pass.kind, x0: pass.x0, y0: pass.y0, dx: pass.dx, pw: pass.pw, ph: pass.ph });
        }
      }
    }
    const next = queue.find((p) => p.sent < p.ph);
    if (next) sendBand(next);
    if (inflight || queue.length) schedule();
  }

  function cancelAll() {
    forget();
    for (const pass of queue.splice(0)) {
      pass.cancelled = true;
      pass.reject(aborted());
    }
    if (inflight && !gpu.isLost()) gl.deleteSync(inflight.fence);
    inflight = null;
    if (tick !== null) caf(tick);
    tick = null;
  }

  gpu.onLost(() => {
    cancelAll();
    hooks.lost();
  });
  gpu.onRestored(() => {
    budget = START_BUDGET;
    hooks.restored();
  });

  return {
    /** Computes a pass ({ x0, y0, dx, pw, ph, maxIter, smooth, juliaC, full }) in bands; resolves with its picture. */
    runPass(geom, onChunk) {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)));
      promise.catch(() => {});
      if (gpu.isLost()) {
        reject(aborted());
        return { promise, cancel: () => {} };
      }
      const kind = geom.full ? "full" : "low";
      const { x0, y0, dx, pw, ph, maxIter } = geom;
      const pass = { kind, x0, y0, dx, pw, ph, maxIter, onChunk, resolve, reject, sent: 0, done: 0, cancelled: false, ...prepare(kind, geom) };
      if (kind === "low") queue.unshift(pass);
      else queue.push(pass);
      stats.passes++;
      schedule();
      return {
        promise,
        cancel() {
          if (pass.cancelled || pass.done >= pass.ph) return;
          pass.cancelled = true;
          const i = queue.indexOf(pass);
          if (i >= 0) queue.splice(i, 1);
          reject(aborted());
        },
      };
    },

    /**
     * Computes a whole pass in one draw, without waiting for it: for a picture that changes with every frame, and only
     * as large as the card can draw in time (pace.js). Null while the context is lost.
     */
    drawNow(geom) {
      if (gpu.isLost()) return null;
      forget();
      const { target, uniforms } = prepare("live", geom);
      gpu.draw(escape, uniforms, target);
      now = { fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), sent: performance.now() };
      gl.flush();
      stats.live++;
      return { target, kind: "live", x0: geom.x0, y0: geom.y0, dx: geom.dx, pw: geom.pw, ph: geom.ph };
    },

    /** How long the card has been working on drawNow's picture, in ms; 0 when it has finished. */
    working() {
      if (!now || gpu.isLost()) return 0;
      if (gl.getSyncParameter(now.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return Math.max(1, performance.now() - now.sent);
      forget();
      return 0;
    },

    /** Keeps a finished picture as a screen source; the one it replaces takes the next pass of its kind. */
    keep(pic) {
      const k = kinds[pic.kind];
      k.spare = k.shown;
      k.shown = pic.target;
      return pic.target;
    },

    /** Draws the best finished picture mapped onto the current view (escapeCpu.js show), in one draw. */
    show(best, cur) {
      if (!best) {
        gpu.draw(fill, { uColor: background }, null);
        return;
      }
      gpu.draw(
        present,
        {
          uPicture: best.source,
          uSize: [best.source.w, best.source.h],
          uOrigin: [(cur.x0 - best.x0) / best.dx, (best.y0 - cur.y0) / best.dx],
          uStep: cur.dx / best.dx,
          uCanvasHeight: cur.h,
          uBackground: background,
        },
        null,
      );
    },

    destroy() {
      cancelAll();
      gpu.dispose();
    },

    debug: { gpu, stats: () => ({ ...stats, budget }) },
  };
}
