// The shared GPU toolkit (specs/005-navier-stokes-fluid-performance/contracts/gpu-toolkit.md).
//
//   import { openGpu } from "../_shared/gpu/index.js";
//   create(canvas, config, ctx) {
//     const gpu = openGpu(canvas, { need: ["floatTarget"], ctx });
//     return gpu ? createGpuInstance(canvas, gpu, config, ctx) : createProcessorInstance(canvas, config, ctx);
//   }
//
// openGpu returns null when the processor path must be used: forced off, no WebGL, or a missing
// capability. A module that gets null has not touched its canvas and then asks for a "2d" context
// as it always did.
import { gpuMode, probeGpu, acquireContext, enableExtensions, resetProbeCache } from "./context.js";
import { createPrograms, IS_TARGET } from "./program.js";
import { createTargets } from "./targets.js";
import { createDraw } from "./draw.js";
import { createPalettes } from "./palette.js";

export { gpuMode, probeGpu, resetProbeCache };
export { DEFAULT_VERTEX, DEFAULT_VERTEX_300 } from "./program.js";

const COPY = `uniform sampler2D uTex;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(uTex, vUv); }`;

const safe = (fn) => {
  try {
    fn();
  } catch (err) {
    // A listener must not stop the others, or the shell's own cleanup.
    console.error(err);
  }
};

function createGpu(canvas, gl, caps, { ctx, onUnrecovered, unrecoveredMs }) {
  const core = {
    canvas,
    gl,
    caps,
    version: caps.version,
    ctx,
    gen: 0, // bumped on every context restore; GPU objects older than this are rebuilt on first use
    lost: false,
    disposed: false,
    ext: enableExtensions(gl, caps.version),
  };
  const programs = createPrograms(core);
  const targets = createTargets(core);
  const { draw } = createDraw(core, programs);
  const paletteTexture = createPalettes(targets);

  const lostListeners = new Set();
  const restoredListeners = new Set();
  let timer = null;

  // Asynchronous read-back (WebGL 2): pixel-pack buffers by byte size, and the handles still open.
  const pboPool = new Map();
  let pboGen = -1;
  const openReadbacks = new Set();

  function onContextLost(event) {
    event.preventDefault(); // lets the browser restore the context
    if (core.disposed) return;
    core.lost = true;
    for (const handle of openReadbacks) handle.lost = true;
    [...lostListeners].forEach((cb) => safe(cb));
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!core.lost || core.disposed) return;
      if (onUnrecovered) safe(onUnrecovered);
      else ctx?.requestRestart?.({ forceProcessor: true });
    }, unrecoveredMs);
  }

  function onContextRestored() {
    if (core.disposed) return;
    clearTimeout(timer);
    core.gen += 1;
    core.ext = enableExtensions(gl, caps.version); // extensions are per context and were lost with it
    core.lost = false;
    [...restoredListeners].forEach((cb) => safe(cb));
  }

  canvas.addEventListener("webglcontextlost", onContextLost, false);
  canvas.addEventListener("webglcontextrestored", onContextRestored, false);

  const copy = programs.program("toolkit:copy", COPY);

  function resize(subject, w, h, { keep = false } = {}) {
    if (subject.read && subject.write) {
      resize(subject.read, w, h, { keep });
      resize(subject.write, w, h, { keep: false });
      return;
    }
    const nw = Math.max(1, Math.round(w));
    const nh = Math.max(1, Math.round(h));
    if (subject.w === nw && subject.h === nh) return;
    const old = subject.reallocate(nw, nh);
    if (!old) return; // lost: the target is rebuilt, empty, on first use
    if (keep) {
      const source = {
        [IS_TARGET]: true,
        bind(unit) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, old.texture);
        },
      };
      draw(copy, { uTex: source }, subject); // resamples, so the picture survives a new size
    }
    gl.deleteTexture(old.texture);
    if (old.fbo) gl.deleteFramebuffer(old.fbo);
  }

  function upload(target, data, region) {
    if (core.lost || core.disposed) return;
    const type = target.info.uploadType === undefined ? target.info.type : target.info.uploadType;
    if (type === null) throw new Error("Uploading to a half-float target is not supported on WebGL 1.");
    const r = region ?? { x: 0, y: 0, w: target.w, h: target.h };
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, type, data);
  }

  /** Reads pixels into `out`. `target` may be `{ w, h, fbo: null }` to read the canvas. */
  function readback(target, out, region) {
    if (target.sampled) throw new Error("A sampled target has no framebuffer to read back.");
    if (core.lost || core.disposed) return out;
    const type = target.info ? target.info.readType : gl.UNSIGNED_BYTE;
    if (type === null) throw new Error("Reading a half-float target needs WebGL 2.");
    const r = region ?? { x: 0, y: 0, w: target.w, h: target.h };
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo ?? null);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.readPixels(r.x, r.y, r.w, r.h, gl.RGBA, type, out);
    return out;
  }

  /** Waits until everything queued has been executed. Used to time the real cost of a frame. */
  function finish() {
    if (core.lost || core.disposed) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /**
   * A pixel-pack buffer of `bytes` from the pool (or a new one), given new, empty storage and left bound to
   * PIXEL_PACK_BUFFER, for readbackAsync to write and fence at once.
   *
   * Chrome keeps a shadow copy of a READ-usage buffer from each fence after the buffer was written, and counts
   * bufferData as a write. A buffer written again while it still holds a copy logs "READ-usage buffer was written, then
   * fenced, but written again before being read back" on every read-back, until the console stops with "too many
   * errors". New storage drops the copy, and must come right before the write: given when the buffer went back to the
   * pool, it would be copied by the fence of the next read-back started in the same frame. The usage stays STREAM_READ,
   * as the WebGL 2 specification advises for buffers that are read back, and as Firefox expects
   * (specs/006-sync-audio-visual contracts/gpu-toolkit-webgl2.md §4).
   */
  function takePixelBuffer(bytes) {
    if (pboGen !== core.gen) {
      pboPool.clear(); // buffers made before a context loss died with it
      pboGen = core.gen;
    }
    const free = pboPool.get(bytes);
    const buf = free && free.length ? free.pop() : gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
    return buf;
  }

  function returnPixelBuffer(bytes, buf, gen) {
    if (core.lost || core.disposed || gen !== core.gen) return;
    if (!pboPool.has(bytes)) pboPool.set(bytes, []);
    pboPool.get(bytes).push(buf);
  }

  /**
   * Starts reading `target` (or a region of it) into a pixel-pack buffer behind a fence, and returns a handle
   * whose poll() gives the pixels once the GPU has finished, without ever blocking (WebGL 2 only;
   * specs/006-sync-audio-visual contracts/gpu-toolkit-webgl2.md §4).
   */
  function readbackAsync(target, region) {
    if (core.version !== 2) throw new Error("Asynchronous read-back needs WebGL 2.");
    if (target.sampled) throw new Error("A sampled target has no framebuffer to read back.");
    const r = region ?? { x: 0, y: 0, w: target.w, h: target.h };
    const type = target.info ? target.info.readType : gl.UNSIGNED_BYTE;
    const ArrayType = target.info ? target.info.Array : Uint8Array;
    const count = r.w * r.h * 4;
    const bytes = count * ArrayType.BYTES_PER_ELEMENT;
    const handle = { lost: false, done: false, poll: () => null, cancel: () => {} };
    if (core.lost || core.disposed) {
      handle.lost = true;
      handle.done = true;
      return handle;
    }
    const gen = core.gen;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo ?? null);
    const buf = takePixelBuffer(bytes); // bound to PIXEL_PACK_BUFFER
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.readPixels(r.x, r.y, r.w, r.h, gl.RGBA, type, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    let sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    openReadbacks.add(handle);

    function release() {
      if (sync && !core.lost && gen === core.gen) gl.deleteSync(sync);
      sync = null;
      openReadbacks.delete(handle);
    }
    handle.poll = () => {
      if (handle.done) return null;
      if (handle.lost || core.lost || core.disposed || gen !== core.gen) {
        handle.lost = true;
        handle.done = true;
        release();
        return null;
      }
      if (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) return null;
      const out = new ArrayType(count);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      handle.done = true;
      release();
      returnPixelBuffer(bytes, buf, gen);
      return out;
    };
    handle.cancel = () => {
      if (handle.done) return;
      handle.done = true;
      const wasLost = handle.lost || core.lost;
      release();
      if (!wasLost) returnPixelBuffer(bytes, buf, gen);
    };
    return handle;
  }

  /** For direct draw calls: builds and binds the program and its uniforms, as draw() does first (null while lost). */
  function useProgram(prog, uniforms = {}) {
    if (core.lost || core.disposed) return null;
    // Build every input texture before anything else is bound, as draw() does.
    for (const v of Object.values(uniforms)) if (v && v[IS_TARGET]) void v.texture;
    return programs.useProgram(prog, uniforms);
  }

  function dispose() {
    if (core.disposed) return;
    core.disposed = true;
    clearTimeout(timer);
    canvas.removeEventListener("webglcontextlost", onContextLost, false);
    canvas.removeEventListener("webglcontextrestored", onContextRestored, false);
    for (const handle of [...openReadbacks]) handle.cancel();
    if (!core.lost) {
      programs.dispose();
      targets.disposeAll();
      if (pboGen === core.gen) for (const list of pboPool.values()) list.forEach((b) => gl.deleteBuffer(b));
    }
    pboPool.clear();
    lostListeners.clear();
    restoredListeners.clear();
    // Browsers cap live contexts and silently lose the oldest. Give this one back at once.
    try {
      core.ext.loseContext?.loseContext();
    } catch {
      /* already lost */
    }
  }

  return {
    canvas,
    gl,
    version: caps.version,
    caps,
    ctx,
    program: programs.program,
    ready: programs.ready,
    target: targets.target,
    pair: targets.pair,
    buffer: targets.buffer,
    draw,
    useProgram,
    resize,
    upload,
    readback,
    readbackAsync,
    finish,
    paletteTexture,
    isLost: () => core.lost,
    onLost(cb) {
      lostListeners.add(cb);
      return () => lostListeners.delete(cb);
    },
    onRestored(cb) {
      restoredListeners.add(cb);
      return () => restoredListeners.delete(cb);
    },
    dispose,
  };
}

/**
 * The GPU path for a module's canvas, or null (use the processor path).
 * options: { need: ["floatTarget", …], ctx, onUnrecovered, unrecoveredMs }
 * If the context is lost and not restored within `unrecoveredMs` (3 s), `onUnrecovered` is called,
 * or, without one, ctx.requestRestart({ forceProcessor: true }).
 */
export function openGpu(canvas, { need = [], ctx = null, onUnrecovered = null, unrecoveredMs = 3000 } = {}) {
  if (!canvas || gpuMode(ctx) === "off") return null;
  const caps = probeGpu({ need });
  if (!caps.ok) return null;
  const gl = acquireContext(canvas, caps);
  if (!gl) return null;
  return createGpu(canvas, gl, caps, { ctx, onUnrecovered, unrecoveredMs });
}
