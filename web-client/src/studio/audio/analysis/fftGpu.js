// The GLSL engine (specs/006-sync-audio-visual/contracts/audio-analysis.md § fftGpu.js, research R20–R21): fft.c's
// analysis as fragment passes on the visualization's own WebGL 2 context, through the shared GPU toolkit. Up to
// `maxRows` windows go in one dispatch (one row each); the magnitudes come back through an asynchronous read-back,
// so the page never waits for the graphics card. The analyser (analyser.js) decides when to use it, and takes
// over on the CPU when it is late, lost or unavailable.
//
// Every draw goes through the toolkit's draw(), which sets the framebuffer, viewport, program, textures and
// blending; the read-backs unbind their pixel-pack buffer. Nothing else is left bound, so the visualization's
// own passes on the same context are unaffected.
import { ANALYSIS } from "./config.js";
import { createCpuFft, twiddleTable, windowTable } from "./fftCpu.js";
import { createFramer } from "./framer.js";
import { paritySignal } from "./testSignal.js";
import { FFT_FIRST, FFT_MAGNITUDE, FFT_STAGE } from "./fftShaders.js";

/** The self-test's window: frame 10 of the parity signal (inside the noise segment, so every bin is busy). */
const SELF_TEST_FRAME = 10;
let selfTestCache = null;
function selfTestCase(fftSize) {
  if (selfTestCache?.fftSize !== fftSize) {
    const framer = createFramer({ fftSize, hopSize: fftSize / 2 });
    const window = framer.push(paritySignal())[SELF_TEST_FRAME];
    selfTestCache = { fftSize, window, expected: createCpuFft({ fftSize }).analyse(window.samples) };
  }
  return selfTestCache;
}

/** The parity bound (contracts/audio-analysis.md "Parity bounds"): |a − b| ≤ 1e-3 + 1e-4·|b|, b the reference. */
function withinParity(got, ref) {
  for (let k = 0; k < ref.length; k++) {
    if (!(Math.abs(got[k] - ref[k]) <= 1e-3 + 1e-4 * Math.abs(ref[k]))) return false; // NaN fails too
  }
  return true;
}

/**
 * @param {object} gpu the visualization's toolkit handle (openGpu)
 * @param {{ fftSize?: number, maxRows?: number, maxInFlight?: number }} [options]
 */
export function createGpuFft(gpu, { fftSize = ANALYSIS.fftSize, maxRows = 32, maxInFlight = 3 } = {}) {
  if (fftSize < 8 || (fftSize & (fftSize - 1)) !== 0) throw new Error("fftSize must be a power of two, at least 8");
  const N = fftSize;
  const half = N / 2;
  const bins = half + 1; // 513
  const magWidth = Math.ceil(bins / 4); // 129 texels, 516 floats per row
  const lostListeners = new Set();
  const restoredListeners = new Set();
  const unsubscribe = [];
  let records = []; // { handle, indexes }, oldest first
  let res = null; // the targets and programs, made on first use
  let destroyed = false;

  const incapable = !gpu?.caps?.webgl2 ? "no-webgl2" : !gpu.caps.floatTarget ? "no-float-targets" : null;
  const eng = {
    available: false,
    reason: incapable,
    maxRows,
    selfTest,
    dispatch,
    poll,
    get inFlight() {
      return records.reduce((n, r) => n + r.indexes.length, 0);
    },
    onLost(cb) {
      lostListeners.add(cb);
      return () => lostListeners.delete(cb);
    },
    onRestored(cb) {
      restoredListeners.add(cb);
      return () => restoredListeners.delete(cb);
    },
    destroy,
  };

  if (!incapable) {
    unsubscribe.push(
      gpu.onLost(() => {
        if (destroyed) return;
        eng.available = false;
        eng.reason = "lost";
        for (const r of records) r.handle.cancel(); // their windows are analysed again on the CPU (analyser.js)
        records = [];
        [...lostListeners].forEach((cb) => cb());
      }),
      gpu.onRestored(() => {
        if (destroyed) return;
        // The targets rebuild on first use (WIN and TW re-seeded through keepData); the analyser runs selfTest()
        // on its next pump() before it dispatches again.
        [...restoredListeners].forEach((cb) => cb());
      }),
    );
  }

  /** The targets and programs, made once (the toolkit rebuilds them on first use after a context restore). */
  function resources() {
    if (res) return res;
    const win = windowTable(N); // Float64Array, rounded to float32 by the Float32Array copy below
    const tw = twiddleTable(N); // [cos, sin] interleaved for m < N/2
    const twData = new Float32Array(half * 4);
    for (let m = 0; m < half; m++) {
      twData[4 * m] = tw[2 * m];
      twData[4 * m + 1] = tw[2 * m + 1];
    }
    const rgba32f = { format: "rgba32f", filter: "nearest" };
    res = {
      samples: gpu.target({ w: N / 4, h: maxRows, ...rgba32f }),
      win: gpu.target({ w: N / 4, h: 1, ...rgba32f, data: Float32Array.from(win), keepData: true }),
      tw: gpu.target({ w: half, h: 1, ...rgba32f, data: twData, keepData: true }),
      pair: gpu.pair({ w: N, h: maxRows, ...rgba32f }),
      mag: gpu.target({ w: magWidth, h: maxRows, ...rgba32f }),
      first: gpu.program("fft:first", FFT_FIRST, { glsl: 300 }),
      stage: gpu.program("fft:stage", FFT_STAGE, { glsl: 300 }),
      magnitude: gpu.program("fft:magnitude", FFT_MAGNITUDE, { glsl: 300 }),
      upload: new Float32Array(N * maxRows),
    };
    return res;
  }

  /** Uploads the windows and runs passes 1–11; MAG then holds one row of magnitudes per window. */
  function run(windows) {
    const r = resources();
    const rows = windows.length;
    for (let i = 0; i < rows; i++) r.upload.set(windows[i].samples, i * N);
    gpu.upload(r.samples, r.upload.subarray(0, N * rows), { x: 0, y: 0, w: N / 4, h: rows });
    const vp = [0, 0, N, rows];
    gpu.draw(r.first, { uSamples: r.samples, uWin: r.win, uHalf: { int: half } }, r.pair.write, { viewport: vp });
    r.pair.swap();
    for (let p = 2; p <= half; p *= 2) {
      gpu.draw(r.stage, { uIn: r.pair.read, uTw: r.tw, uP: { int: p }, uHalf: { int: half } }, r.pair.write, { viewport: vp });
      r.pair.swap();
    }
    gpu.draw(r.magnitude, { uIn: r.pair.read, uHalf: { int: half } }, r.mag, { viewport: [0, 0, magWidth, rows] });
    return r;
  }

  /**
   * The one-time synchronous check, at start and after each restore: frame 10 of the parity signal, dispatched,
   * read back with the synchronous readback(), compared with the CPU engine within the parity bound.
   */
  function selfTest() {
    if (destroyed) return false;
    if (incapable) {
      eng.available = false;
      eng.reason = incapable;
      return false;
    }
    if (gpu.isLost()) {
      eng.available = false;
      eng.reason = "lost";
      return false;
    }
    let ok = false;
    try {
      const { window, expected } = selfTestCase(N);
      const r = run([window]);
      const out = new Float32Array(magWidth * 4);
      gpu.readback(r.mag, out, { x: 0, y: 0, w: magWidth, h: 1 });
      ok = !gpu.isLost() && withinParity(out.subarray(0, bins), expected);
    } catch (err) {
      // A shader the driver will not compile, or a target it will not render to: the CPU engine takes over.
      console.warn("The graphics analysis self-test failed:", err);
      ok = false;
    }
    eng.available = ok;
    eng.reason = ok ? null : gpu.isLost() ? "lost" : "self-test";
    return ok;
  }

  /** At most maxRows windows → true when dispatched; false while maxInFlight dispatches are pending, or lost. */
  function dispatch(windows) {
    if (destroyed || !eng.available || gpu.isLost() || records.length >= maxInFlight) return false;
    if (!windows.length) return true;
    if (windows.length > maxRows) throw new Error(`a dispatch has at most ${maxRows} windows`);
    const r = run(windows);
    const handle = gpu.readbackAsync(r.mag, { x: 0, y: 0, w: magWidth, h: windows.length });
    records.push({ handle, indexes: windows.map((w) => w.index) });
    return true;
  }

  /** The finished dispatches, oldest first, each in index order; stops at the first unfinished one. Never blocks. */
  function poll() {
    const out = [];
    while (records.length) {
      const { handle, indexes } = records[0];
      const data = handle.poll();
      if (!data) {
        if (handle.done) {
          records.shift(); // lost: nothing will come; the analyser has re-analysed those windows
          continue;
        }
        break;
      }
      records.shift();
      const stride = magWidth * 4;
      for (let i = 0; i < indexes.length; i++) out.push({ index: indexes[i], magnitudes: data.slice(i * stride, i * stride + bins) });
    }
    return out;
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    eng.available = false;
    unsubscribe.forEach((off) => off?.());
    for (const r of records) r.handle.cancel();
    records = [];
    if (res) {
      res.samples.dispose();
      res.win.dispose();
      res.tw.dispose();
      res.pair.dispose();
      res.mag.dispose();
      res = null;
    }
    lostListeners.clear();
    restoredListeners.clear();
  }

  return eng;
}
