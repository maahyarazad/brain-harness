// A static (drawn-once) visualization on the graphics card: the counterpart of staticInstance (instance.js) for a
// module whose picture is GPU work.
//
// draw(cfg, { w, h, layer }) returns a generator. Each value it yields ends a chunk of GPU work, and a number is the
// fraction done, as with staticInstance. The instance runs one chunk per animation frame, and starts the next only once
// the graphics card has finished the last (a fence), so a slow card is never handed more than about a frame of work.
// The value of a yield expression is the number of animation frames the chunk before it took (1: done by the next
// frame), so a generator can size its chunks to the card: start small, grow while the card keeps up (ifsGpu.js
// nextRounds). The first chunk runs inside create(), so it should be small.
//
// The generator draws into `layer`, an RGBA8 target the size of the canvas. After each chunk the layer is copied to the
// canvas; for an update from an animated sweep it is copied once, at the end, so a sweep never shows a half-drawn
// picture (staticInstance does the same with an off-screen canvas). After a context restore the picture is drawn again.
const COPY = `uniform sampler2D uLayer;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(uLayer, vUv); }`;

const raf = (cb) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : setTimeout(cb, 16));
const caf = (id) => (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame(id) : clearTimeout(id));

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} gpu the toolkit, from openGpu
 * @param {object} config
 * @param {object} ctx
 * @param {(cfg: object, size: { w: number, h: number, layer: object }) => Generator} draw
 * @param {{ debug?: object, onDestroy?: () => void }} [options] `debug` is merged into `__debug` (development builds only)
 */
export function staticGpuInstance(canvas, gpu, config, ctx, draw, { debug = {}, onDestroy = null } = {}) {
  const gl = gpu.gl;
  let cfg = config;
  const layer = gpu.target({ w: canvas.width, h: canvas.height });
  const copy = gpu.program("static:copy", COPY);
  let task = null; // { gen, sweep, fence, frames }
  let frame = null;
  let destroyed = false;

  const present = () => gpu.draw(copy, { uLayer: layer }, null);

  function stop() {
    if (frame !== null) caf(frame);
    frame = null;
    if (task?.fence && !gpu.isLost()) gl.deleteSync(task.fence);
    task = null;
  }

  function start({ sweep = false } = {}) {
    stop();
    if (destroyed || gpu.isLost()) return;
    if (layer.w !== canvas.width || layer.h !== canvas.height) gpu.resize(layer, canvas.width, canvas.height);
    task = { gen: draw(cfg, { w: canvas.width, h: canvas.height, layer }), sweep, fence: null, frames: 0 };
    tick();
  }

  function tick() {
    frame = null;
    const t = task;
    if (!t || destroyed || gpu.isLost()) return;
    if (t.fence) {
      t.frames += 1;
      if (gl.getSyncParameter(t.fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
        frame = raf(tick);
        return;
      }
      gl.deleteSync(t.fence);
      t.fence = null;
    }
    let r;
    try {
      r = t.gen.next(t.frames);
    } catch (err) {
      task = null;
      throw err;
    }
    if (task !== t) return; // the generator started a new picture or stopped this one
    if (r.done) {
      present();
      task = null;
      ctx.reportProgress(1);
      return;
    }
    if (typeof r.value === "number") ctx.reportProgress(r.value);
    if (!t.sweep) present();
    t.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    t.frames = 0;
    gl.flush();
    frame = raf(tick);
  }

  gpu.onLost(() => {
    if (frame !== null) caf(frame);
    frame = null;
    task = null; // its fence died with the context
  });
  gpu.onRestored(() => start());

  start();

  return {
    path: "gpu",
    get config() {
      return cfg;
    },
    redraw: start,
    update(c, _changed, meta) {
      cfg = c;
      start({ sweep: Boolean(meta?.sweep) });
    },
    /** True until the picture for the current settings is finished. */
    isBusy: () => task !== null,
    resize() {
      start();
    },
    destroy() {
      destroyed = true;
      stop();
      onDestroy?.();
      gpu.dispose();
    },
    ...(import.meta.env.MODE !== "production" ? { __debug: { gpu, layer, ...debug } } : {}),
  };
}
