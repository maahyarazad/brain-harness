// The dispatcher between the two analysis engines (specs/006-sync-audio-visual/contracts/audio-analysis.md
// § analyser.js, data-model.md §2.8, research R22). It chooses the GLSL engine when it can, falls back to the CPU
// engine (a lost context, windows the GPU has not taken within 100 ms, a hidden tab), and emits the spectra
// strictly in window order, each exactly once, whichever engine made them. The clock is injected.

const CPU_LABELS = {
  forced: "CPU (?fft=cpu)",
  "no-gpu": "CPU",
  "no-webgl2": "CPU (no WebGL 2)",
  "no-float-targets": "CPU (no float render targets)",
  "self-test": "CPU (graphics self-test failed)",
  lost: "CPU (graphics context lost)",
};

/** The text the Analysis panel shows for an engine and the reason it is on the CPU (FR-037). */
export function engineLabel(engine, reason) {
  return engine === "gpu" ? "GPU (GLSL)" : CPU_LABELS[reason] ?? "CPU";
}

/**
 * @param {object} o
 * @param {{ sampleRate: number, hopSize: number }} o.config ANALYSIS
 * @param {{ analyse(samples: Float32Array): Float32Array }} o.cpu the CPU engine
 * @param {object|null} [o.gpu] the GLSL engine (createGpuFft) on the visualization's context, or null
 * @param {"auto"|"cpu"} [o.force] "cpu" from the page address ?fft=cpu
 * @param {() => number} [o.now] milliseconds
 * @param {(magnitudes: Float32Array, index: number, engine: "gpu"|"cpu") => void} o.onSpectrum
 * @param {(drop: { frames: number }) => void} [o.onDrop] windows that will never give a spectrum (the safety valve)
 */
export function createAnalyser({
  config,
  cpu,
  gpu = null,
  force = "auto",
  now = () => 0,
  takeoverMs = 100,
  maxBacklogS = 2,
  onSpectrum,
  onDrop = () => {},
}) {
  const maxBacklog = Math.floor((maxBacklogS * config.sampleRate) / config.hopSize); // 172 windows at 44.1 kHz
  const maxRows = gpu?.maxRows ?? 32;
  const undelivered = new Map(); // index → { window, queuedAt }, in index order
  const results = new Map(); // index → { magnitudes, by }: waiting for an earlier index
  const dispatched = new Set(); // indexes in flight on the GPU
  const stats = { analysed: 0, onGpu: 0, onCpu: 0, dropped: 0, takeovers: 0 };
  const unsubscribe = [];
  let pending = []; // windows waiting for the next GPU dispatch
  let nextIndex = null;
  let engine = "cpu";
  let reason = null;
  let needsSelfTest = false;
  let destroyed = false;

  if (force === "cpu") reason = "forced";
  else if (!gpu) reason = "no-gpu";
  else if (gpu.selfTest()) engine = "gpu";
  else reason = gpu.reason ?? "self-test";

  if (gpu && force !== "cpu") {
    unsubscribe.push(
      gpu.onLost(() => {
        if (destroyed) return;
        engine = "cpu";
        reason = "lost";
        needsSelfTest = false;
        dispatched.clear();
        analyseAllOnCpu();
      }),
      gpu.onRestored(() => {
        if (!destroyed && reason === "lost") needsSelfTest = true;
      }),
    );
  }

  /** Emits every result that is next in line. */
  function flush() {
    while (!destroyed && results.has(nextIndex)) {
      const { magnitudes, by } = results.get(nextIndex);
      results.delete(nextIndex);
      undelivered.delete(nextIndex);
      dispatched.delete(nextIndex);
      stats.analysed++;
      if (by === "gpu") stats.onGpu++;
      else stats.onCpu++;
      const index = nextIndex++;
      onSpectrum(magnitudes, index, by);
    }
  }

  /** Stores a result unless it is late (already emitted) or a duplicate. */
  function store(index, magnitudes, by) {
    if (!undelivered.has(index) || results.has(index)) return;
    results.set(index, { magnitudes, by });
  }

  /** The takeover and the loss: every window not emitted yet is analysed on the CPU now, in order. */
  function analyseAllOnCpu() {
    pending = [];
    for (const [index, entry] of undelivered) store(index, cpu.analyse(entry.window.samples), "cpu");
    flush();
  }

  /** More than maxBacklogS of windows waiting: drop the oldest and report them, so timestamps stay right. */
  function safetyValve() {
    if (undelivered.size <= maxBacklog) return;
    const excess = undelivered.size - maxBacklog;
    const dropped = [...undelivered.keys()].slice(0, excess);
    for (const index of dropped) {
      undelivered.delete(index);
      results.delete(index);
      dispatched.delete(index);
    }
    pending = pending.filter((w) => undelivered.has(w.index));
    nextIndex = undelivered.keys().next().value;
    stats.dropped += excess;
    onDrop({ frames: excess });
    flush();
  }

  function push(window) {
    if (destroyed) return;
    if (nextIndex === null) nextIndex = window.index;
    undelivered.set(window.index, { window, queuedAt: now() });
    if (engine === "cpu") {
      store(window.index, cpu.analyse(window.samples), "cpu");
      flush();
      return;
    }
    pending.push(window);
    // The takeover check runs here, in the batch handler: background tabs throttle timers, not the worklet's messages.
    const oldest = undelivered.values().next().value;
    if (oldest && now() - oldest.queuedAt > takeoverMs) {
      stats.takeovers++;
      analyseAllOnCpu();
      return;
    }
    safetyValve();
  }

  /** Once per animation frame: re-test after a restore, read back what the GPU finished, dispatch what waits. */
  function pump() {
    if (destroyed || !gpu || force === "cpu") return;
    if (needsSelfTest) {
      needsSelfTest = false;
      if (gpu.selfTest()) {
        engine = "gpu";
        reason = null;
      } else {
        reason = gpu.reason ?? "self-test";
      }
    }
    if (engine !== "gpu") return;
    for (const { index, magnitudes } of gpu.poll()) store(index, magnitudes, "gpu");
    flush();
    while (pending.length) {
      const batch = pending.slice(0, maxRows);
      if (!gpu.dispatch(batch)) break;
      pending = pending.slice(batch.length);
      for (const w of batch) dispatched.add(w.index);
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    unsubscribe.forEach((off) => off?.());
    gpu?.destroy();
    undelivered.clear();
    results.clear();
    dispatched.clear();
    pending = [];
  }

  return {
    push,
    pump,
    destroy,
    get engine() {
      return engine;
    },
    get reason() {
      return reason;
    },
    get stats() {
      return { ...stats, inFlight: dispatched.size };
    },
  };
}
