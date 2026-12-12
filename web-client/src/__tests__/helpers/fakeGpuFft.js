// A fake GLSL engine with the interface of createGpuFft (specs/006-sync-audio-visual/contracts/audio-analysis.md
// § fftGpu.js), for testing the analyser and the session in jsdom. Its dispatches finish after a scripted number
// of polls, possibly out of order, and it can be lost and restored.
import { createCpuFft } from "../../studio/audio/analysis/fftCpu.js";

/**
 * @param {object} o
 * @param {(samples: Float32Array) => Float32Array} [o.compute] magnitudes of one window (default: the CPU engine)
 * @param {number | ((dispatchNumber: number) => number)} [o.completeAfter] polls until a dispatch is done
 * @param {"fifo" | "shuffled"} [o.order] "shuffled" returns the dispatches that finish in the same poll newest first
 * @param {boolean} [o.selfTestPasses]
 * @param {boolean} [o.capable] false: like WebGL 1 or no float targets; never available (reason `incapableReason`)
 */
export function fakeGpuFft({
  compute,
  completeAfter = 1,
  order = "fifo",
  selfTestPasses = true,
  capable = true,
  incapableReason = "no-webgl2",
  maxRows = 32,
  maxInFlight = 3,
} = {}) {
  const cpu = createCpuFft({ fftSize: 1024 });
  const calc = compute ?? ((samples) => cpu.analyse(samples));
  const lostCallbacks = new Set();
  const restoredCallbacks = new Set();
  let records = [];
  let dispatchNumber = 0;

  const engine = {
    available: false,
    reason: capable ? null : incapableReason,
    maxRows,
    dispatches: [],
    selfTestCalls: 0,
    destroyed: false,
    selfTest() {
      engine.selfTestCalls++;
      if (!capable) return false;
      engine.available = selfTestPasses;
      engine.reason = selfTestPasses ? null : "self-test";
      return engine.available;
    },
    dispatch(windows) {
      if (!engine.available || records.length >= maxInFlight) return false;
      if (windows.length > maxRows) throw new Error(`a dispatch has at most ${maxRows} rows`);
      const after = typeof completeAfter === "function" ? completeAfter(dispatchNumber) : completeAfter;
      dispatchNumber++;
      records.push({
        after,
        polls: 0,
        indexes: windows.map((w) => w.index),
        results: windows.map((w) => ({ index: w.index, magnitudes: calc(w.samples) })),
      });
      engine.dispatches.push(windows.map((w) => w.index));
      return true;
    },
    poll() {
      if (!engine.available) return [];
      for (const r of records) r.polls++;
      const done = records.filter((r) => r.polls >= r.after);
      records = records.filter((r) => r.polls < r.after);
      return (order === "shuffled" ? done.reverse() : done).flatMap((r) => r.results);
    },
    get inFlight() {
      return records.flatMap((r) => r.indexes);
    },
    onLost(cb) {
      lostCallbacks.add(cb);
      return () => lostCallbacks.delete(cb);
    },
    onRestored(cb) {
      restoredCallbacks.add(cb);
      return () => restoredCallbacks.delete(cb);
    },
    destroy() {
      engine.destroyed = true;
      records = [];
    },
    // ---- test controls ----
    /** The graphics context is lost: in-flight dispatches never finish. */
    lose() {
      engine.available = false;
      engine.reason = "lost";
      records = [];
      [...lostCallbacks].forEach((cb) => cb());
    },
    /** The context is back: still unavailable until selfTest() passes again. */
    restore() {
      [...restoredCallbacks].forEach((cb) => cb());
    },
  };
  return engine;
}
