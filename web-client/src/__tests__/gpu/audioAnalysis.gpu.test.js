// The GLSL analysis engine on a real WebGL 2 implementation (SwiftShader), against the CPU engine
// (specs/006-sync-audio-visual/contracts/audio-analysis.md § fftGpu.js Tests; task T118). The CPU engine is itself
// proven against fft.c in jsdom (fftCpu.test.js, the parity fixture), so matching it here closes the chain:
// GLSL engine ≈ CPU engine ≈ fft.c.
import { afterAll, afterEach, describe, expect, test } from "vitest";
import { makeCanvas, lose, restore } from "./gpuHarness.js";
import { openGpu, resetProbeCache } from "../../studio/visualizations/_shared/gpu/index.js";
import { createGpuFft } from "../../studio/audio/analysis/fftGpu.js";
import { createCpuFft } from "../../studio/audio/analysis/fftCpu.js";
import { createFramer } from "../../studio/audio/analysis/framer.js";
import { createAnalyser } from "../../studio/audio/analysis/analyser.js";
import { paritySignal } from "../../studio/audio/analysis/testSignal.js";
import { ANALYSIS } from "../../studio/audio/analysis/config.js";

let opened = [];
afterEach(() => {
  for (const { eng, gpu } of opened) {
    eng?.destroy();
    gpu?.dispose();
  }
  opened = [];
  delete globalThis.__VIZ_GL_VERSION__;
  resetProbeCache();
});

function open(need = ["webgl2", "floatTarget"]) {
  const canvas = makeCanvas(16, 16);
  const gpu = openGpu(canvas, { need });
  expect(gpu, "this browser offers WebGL 2 with float render targets").toBeTruthy();
  const entry = { gpu, eng: null, canvas };
  opened.push(entry);
  return entry;
}

function engine(options) {
  const entry = open();
  entry.eng = createGpuFft(entry.gpu, options);
  return entry;
}

const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
/** A short pause after a loss: Chromium allows restoreContext() only once the lost event's dispatch has finished. */
const settle = () => new Promise((r) => setTimeout(r, 30));
/**
 * Long tests: when the whole GPU project runs, its files share one software renderer, and a read-back can wait
 * behind another file's work for many seconds. A test that is really stuck still fails, just later.
 */
const LONG = { timeout: 600000 };
const WINDOWS = createFramer(ANALYSIS).push(paritySignal()); // the 86 windows of the parity signal
const cpu = createCpuFft(ANALYSIS);
const REFERENCE = WINDOWS.map((w) => cpu.analyse(w.samples));

/** The parity bound (contracts/audio-analysis.md "Parity bounds"): per bin, |a − b| ≤ 1e-3 + 1e-4·|b|. */
function worstExcess(got, ref) {
  let worst = -Infinity;
  for (let k = 0; k < ref.length; k++) worst = Math.max(worst, Math.abs(got[k] - ref[k]) - (1e-3 + 1e-4 * Math.abs(ref[k])));
  return worst; // ≤ 0 when every bin is within the bound
}

/**
 * Polls the engine once per animation frame until `count` windows have come back. One frame is usual and three at
 * most when the browser is not busy (contracts/audio-analysis.md). The wait is bounded by time, not by frames,
 * because the GPU project's files share one software renderer, where a read-back can wait behind another file's
 * work (toolkit.gpu.test.js, pollUntilData). The frames each dispatch needed are logged for measurements.md.
 */
const measured = { worstError: 0, worstRatio: 0 };
const latencies = []; // frames from dispatch() to the result, per dispatch
async function collect(eng, count, ms = 120000) {
  const end = performance.now() + ms;
  const out = [...eng.poll()];
  let frames = 0;
  while (out.length < count && performance.now() < end) {
    await frame();
    frames++;
    out.push(...eng.poll());
  }
  latencies.push(frames);
  return out;
}

/** Keeps the largest difference from the CPU engine, and its largest share of the bound, for the log. */
function note(got, ref) {
  for (let k = 0; k < ref.length; k++) {
    const d = Math.abs(got[k] - ref[k]);
    measured.worstError = Math.max(measured.worstError, d);
    measured.worstRatio = Math.max(measured.worstRatio, d / (1e-3 + 1e-4 * Math.abs(ref[k])));
  }
}

afterAll(() => {
  const sorted = [...latencies].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : NaN;
  const within3 = sorted.filter((f) => f <= 3).length;
  console.info(
    `[audioAnalysis] ${sorted.length} dispatches; frames before a result: median ${median}, at most 3 for ${within3}, largest ${sorted.at(-1)}; ` +
      `largest |GLSL − CPU|: ${measured.worstError.toExponential(3)} (${(100 * measured.worstRatio).toFixed(1)}% of the parity bound)`,
  );
});

describe("createGpuFft (the GLSL engine)", () => {
  test("is available on WebGL 2 with float targets, and its self-test passes on SwiftShader", () => {
    const { eng } = engine();
    expect(eng.selfTest()).toBe(true);
    expect(eng.available).toBe(true);
    expect(eng.reason).toBeNull();
    expect(eng.maxRows).toBe(32);
  });

  for (const rows of [1, 2, 7, 32]) {
    test(`every window of the parity signal matches the CPU engine, in batches of ${rows}`, LONG, async () => {
      const { eng } = engine();
      expect(eng.selfTest()).toBe(true);
      // As the analyser does: keep dispatching while the engine accepts (up to 3 dispatches in flight), and poll
      // once per animation frame. Each dispatch's latency in frames is kept for the log.
      const got = [];
      const sentAt = new Map(); // first index of a dispatch → frame number
      let next = 0;
      let frames = 0;
      const end = performance.now() + 300000;
      while (got.length < WINDOWS.length && performance.now() < end) {
        while (next < WINDOWS.length && eng.dispatch(WINDOWS.slice(next, next + rows))) {
          sentAt.set(next, frames);
          next += rows;
        }
        for (const r of eng.poll()) {
          if (sentAt.has(r.index)) latencies.push(frames - sentAt.get(r.index));
          got.push(r);
        }
        if (got.length < WINDOWS.length) {
          await frame();
          frames++;
        }
      }
      expect(got.map((r) => r.index), "every window, once, in order").toEqual(WINDOWS.map((w) => w.index));
      for (const r of got) {
        expect(r.magnitudes).toBeInstanceOf(Float32Array);
        expect(r.magnitudes.length).toBe(513);
        expect(worstExcess(r.magnitudes, REFERENCE[r.index]), `window ${r.index} is within the parity bound`).toBeLessThanOrEqual(0);
        note(r.magnitudes, REFERENCE[r.index]);
      }
      expect(eng.inFlight).toBe(0);
    });
  }

  test("poll() gives each dispatch's windows in index order, oldest dispatch first; with 3 pending, dispatch() refuses", LONG, async () => {
    const { eng } = engine();
    expect(eng.selfTest()).toBe(true);
    expect(eng.dispatch(WINDOWS.slice(0, 3))).toBe(true);
    expect(eng.dispatch(WINDOWS.slice(3, 5))).toBe(true);
    expect(eng.dispatch(WINDOWS.slice(5, 9))).toBe(true);
    expect(eng.inFlight).toBe(9);
    expect(eng.dispatch(WINDOWS.slice(9, 10))).toBe(false); // maxInFlight (3) dispatches pending
    const got = await collect(eng, 9);
    expect(got.map((r) => r.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(eng.inFlight).toBe(0);
    expect(eng.dispatch(WINDOWS.slice(9, 10))).toBe(true); // room again
    const next = await collect(eng, 1);
    expect(next.map((r) => r.index)).toEqual([9]);
  });

  test("a context loss during a dispatch: unavailable, that dispatch never returns; after the restore and a self-test it matches again", LONG, async () => {
    const entry = engine();
    const { eng, gpu, canvas } = entry;
    expect(eng.selfTest()).toBe(true);
    const lostCalls = [];
    const restoredCalls = [];
    eng.onLost(() => lostCalls.push(1));
    eng.onRestored(() => restoredCalls.push(1));
    expect(eng.dispatch(WINDOWS.slice(20, 24))).toBe(true);
    await lose(canvas, gpu.gl);
    expect(lostCalls).toHaveLength(1);
    expect(eng.available).toBe(false);
    expect(eng.reason).toBe("lost");
    expect(eng.poll()).toEqual([]);
    expect(eng.inFlight).toBe(0); // the analyser re-analyses those windows on the CPU
    expect(eng.dispatch(WINDOWS.slice(24, 25))).toBe(false);
    await settle();
    await restore(canvas);
    expect(restoredCalls).toHaveLength(1);
    await frame();
    expect(eng.poll()).toEqual([]); // the dispatch made before the loss never comes back
    expect(eng.selfTest()).toBe(true);
    expect(eng.available).toBe(true);
    expect(eng.reason).toBeNull();
    const batch = WINDOWS.slice(30, 37);
    expect(eng.dispatch(batch)).toBe(true);
    const got = await collect(eng, batch.length);
    expect(got.map((r) => r.index)).toEqual(batch.map((w) => w.index));
    for (const r of got) expect(worstExcess(r.magnitudes, REFERENCE[r.index])).toBeLessThanOrEqual(0);
  });

  test("with WebGL 1 forced, the engine is never available, and says why", () => {
    globalThis.__VIZ_GL_VERSION__ = 1;
    resetProbeCache();
    const entry = open([]);
    expect(entry.gpu.version).toBe(1);
    entry.eng = createGpuFft(entry.gpu);
    expect(entry.eng.available).toBe(false);
    expect(entry.eng.reason).toBe("no-webgl2");
    expect(entry.eng.selfTest()).toBe(false);
    expect(entry.eng.reason).toBe("no-webgl2");
    expect(entry.eng.dispatch(WINDOWS.slice(0, 1))).toBe(false);
    expect(entry.eng.poll()).toEqual([]);
  });

  test("destroy() releases everything; later calls do nothing", async () => {
    const { eng, gpu } = engine();
    expect(eng.selfTest()).toBe(true);
    expect(eng.dispatch(WINDOWS.slice(0, 2))).toBe(true);
    eng.destroy();
    expect(eng.available).toBe(false);
    expect(eng.dispatch(WINDOWS.slice(2, 3))).toBe(false);
    await frame();
    expect(eng.poll()).toEqual([]);
    expect(gpu.gl.getError()).toBe(gpu.gl.NO_ERROR);
  });
});

describe("the analyser with both real engines", () => {
  test("all 86 windows of the parity signal, pumped once per animation frame: every spectrum, in order, within the bound, most on the GPU", LONG, async () => {
    const entry = open();
    let clock = 0;
    const emitted = [];
    const analyser = createAnalyser({
      config: ANALYSIS,
      cpu: createCpuFft(ANALYSIS),
      gpu: createGpuFft(entry.gpu),
      now: () => clock,
      // No takeover by the clock: a busy software renderer could otherwise hand every window to the CPU, and this test
      // is about the GPU path end to end. The takeover itself is tested in jsdom (analyser.test.js).
      takeoverMs: 1e9,
      onSpectrum: (magnitudes, index, by) => emitted.push({ magnitudes: Float32Array.from(magnitudes), index, by }),
    });
    entry.eng = { destroy: () => analyser.destroy() };
    expect(analyser.engine).toBe("gpu");
    // About 11.6 ms of audio per window, so a 60 fps frame brings one or two: push them in the same rhythm.
    for (let i = 0; i < WINDOWS.length; i += 2) {
      analyser.push(WINDOWS[i]);
      if (WINDOWS[i + 1]) analyser.push(WINDOWS[i + 1]);
      analyser.pump();
      await frame();
      clock += 16.7;
    }
    const end = performance.now() + 300000; // a busy software renderer can be slow (collect above)
    while (emitted.length < WINDOWS.length && performance.now() < end) {
      analyser.pump();
      await frame();
    }
    expect(emitted.map((e) => e.index)).toEqual(WINDOWS.map((w) => w.index));
    for (const e of emitted) expect(worstExcess(e.magnitudes, REFERENCE[e.index]), `window ${e.index} (${e.by})`).toBeLessThanOrEqual(0);
    const stats = analyser.stats;
    expect(stats.analysed).toBe(86);
    expect(stats.onGpu).toBeGreaterThan(0);
    expect(stats.onGpu + stats.onCpu).toBe(86);
    expect(stats.dropped).toBe(0);
  });
});
