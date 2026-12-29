// @vitest-environment node
// specs/006-sync-audio-visual/contracts/audio-analysis.md § analyser.js (task T094): engine choice, order,
// CPU takeover, context loss and the safety valve, with a fake GLSL engine.
import { describe, expect, test } from "vitest";
import { createAnalyser, engineLabel } from "../../../studio/audio/analysis/analyser.js";
import { createCpuFft } from "../../../studio/audio/analysis/fftCpu.js";
import { createFramer } from "../../../studio/audio/analysis/framer.js";
import { paritySignal } from "../../../studio/audio/analysis/testSignal.js";
import { ANALYSIS } from "../../../studio/audio/analysis/config.js";
import { fakeGpuFft } from "../../helpers/fakeGpuFft.js";

const WINDOWS = createFramer(ANALYSIS).push(paritySignal()); // 86 real windows
/** Windows beyond the 86 of the parity signal (for the backlog test), with their own indexes. */
const windowAt = (index) => ({ index, endSample: (index + 1) * 512, samples: WINDOWS[index % WINDOWS.length].samples });

function setup({ gpu = fakeGpuFft(), force = "auto", takeoverMs = 100 } = {}) {
  let time = 0;
  const out = [];
  const drops = [];
  const analyser = createAnalyser({
    config: ANALYSIS,
    cpu: createCpuFft(ANALYSIS),
    gpu,
    force,
    now: () => time,
    takeoverMs,
    onSpectrum: (magnitudes, index, engine) => out.push({ magnitudes, index, engine }),
    onDrop: (d) => drops.push(d),
  });
  return { analyser, gpu, out, drops, advance: (ms) => (time += ms) };
}
const indexes = (out) => out.map((o) => o.index);
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);

describe("choosing the engine", () => {
  test("with no GL context passed, every window is analysed on the CPU at once, in order", () => {
    const { analyser, out } = setup({ gpu: null });
    expect([analyser.engine, analyser.reason]).toEqual(["cpu", "no-gpu"]);
    WINDOWS.slice(0, 5).forEach((w) => analyser.push(w));
    expect(indexes(out)).toEqual([0, 1, 2, 3, 4]);
    expect(out.every((o) => o.engine === "cpu" && o.magnitudes.length === 513)).toBe(true);
    expect(analyser.stats).toMatchObject({ analysed: 5, onCpu: 5, onGpu: 0, inFlight: 0, dropped: 0 });
  });

  test("a GL context whose self-test passes makes the GPU the engine", () => {
    const { analyser, gpu } = setup();
    expect(gpu.selfTestCalls).toBe(1);
    expect([analyser.engine, analyser.reason]).toEqual(["gpu", null]);
  });

  test.each([
    ["a failing self-test", { selfTestPasses: false }, "self-test"],
    ["WebGL 1", { capable: false, incapableReason: "no-webgl2" }, "no-webgl2"],
    ["no float render targets", { capable: false, incapableReason: "no-float-targets" }, "no-float-targets"],
  ])("%s leaves the CPU as the engine, with the reason", (_, options, reason) => {
    const { analyser, out } = setup({ gpu: fakeGpuFft(options) });
    expect([analyser.engine, analyser.reason]).toEqual(["cpu", reason]);
    analyser.push(WINDOWS[0]);
    expect(indexes(out)).toEqual([0]);
  });

  test("force: 'cpu' (?fft=cpu) never touches the GPU engine", () => {
    const { analyser, gpu } = setup({ force: "cpu" });
    WINDOWS.slice(0, 4).forEach((w) => analyser.push(w));
    analyser.pump();
    expect(gpu.selfTestCalls).toBe(0);
    expect(gpu.dispatches).toEqual([]);
    expect([analyser.engine, analyser.reason]).toEqual(["cpu", "forced"]);
  });

  test("the readout texts", () => {
    expect(engineLabel("gpu", null)).toBe("GPU (GLSL)");
    expect(engineLabel("cpu", "forced")).toBe("CPU (?fft=cpu)");
    expect(engineLabel("cpu", "no-gpu")).toBe("CPU");
    expect(engineLabel("cpu", "no-webgl2")).toBe("CPU (no WebGL 2)");
    expect(engineLabel("cpu", "no-float-targets")).toBe("CPU (no float render targets)");
    expect(engineLabel("cpu", "self-test")).toBe("CPU (graphics self-test failed)");
    expect(engineLabel("cpu", "lost")).toBe("CPU (graphics context lost)");
  });
});

describe("the GPU path", () => {
  test("windows are dispatched in pump() and emitted later, strictly in order, whatever order the GPU finishes in", () => {
    const gpu = fakeGpuFft({ completeAfter: (n) => [3, 1, 2, 1][n % 4], order: "shuffled" });
    const { analyser, out } = setup({ gpu });
    let next = 0;
    for (let frame = 0; frame < 60; frame++) {
      for (let k = 0; k < 2 && next < WINDOWS.length; k++) analyser.push(WINDOWS[next++]);
      analyser.pump();
    }
    expect(indexes(out)).toEqual(range(0, WINDOWS.length));
    expect(out.every((o) => o.engine === "gpu")).toBe(true);
    expect(analyser.stats).toMatchObject({ analysed: 86, onGpu: 86, onCpu: 0, inFlight: 0 });
    expect(gpu.dispatches.flat()).toEqual(range(0, 86));
  });

  test("a window is not analysed until the next pump, and at most maxRows go in one dispatch", () => {
    const gpu = fakeGpuFft({ completeAfter: 1 });
    const { analyser, out } = setup({ gpu });
    WINDOWS.slice(0, 40).forEach((w) => analyser.push(w));
    expect(out).toEqual([]);
    analyser.pump();
    expect(gpu.dispatches.map((d) => d.length)).toEqual([32, 8]);
    expect(analyser.stats.inFlight).toBe(40);
    analyser.pump();
    expect(indexes(out)).toEqual(range(0, 40));
  });
});

describe("falling back to the CPU", () => {
  test("windows waiting more than 100 ms for the GPU go to the CPU, and the late GPU results are ignored", () => {
    const gpu = fakeGpuFft({ completeAfter: 2 });
    const { analyser, out, advance } = setup({ gpu });
    analyser.push(WINDOWS[0]);
    analyser.push(WINDOWS[1]);
    analyser.pump(); // 0 and 1 are in flight
    analyser.push(WINDOWS[2]);
    analyser.push(WINDOWS[3]); // pending, no animation frame comes (a hidden tab)
    advance(150);
    analyser.push(WINDOWS[4]);
    expect(indexes(out)).toEqual([0, 1, 2, 3, 4]);
    expect(out.every((o) => o.engine === "cpu")).toBe(true);
    expect(analyser.stats.takeovers).toBe(1);
    analyser.pump();
    analyser.pump(); // the dispatch of 0 and 1 finishes now: its results are dropped
    expect(indexes(out)).toEqual([0, 1, 2, 3, 4]);
    expect(analyser.engine).toBe("gpu"); // a takeover does not change the engine
  });

  test("a lost context re-analyses the windows in flight on the CPU, with no gap; after a restore the GPU returns", () => {
    const gpu = fakeGpuFft({ completeAfter: 5 });
    const { analyser, out } = setup({ gpu });
    for (let i = 0; i < 3; i++) {
      analyser.push(WINDOWS[i]);
      analyser.pump(); // three dispatches in flight
    }
    expect(analyser.stats.inFlight).toBe(3);
    gpu.lose();
    expect(indexes(out)).toEqual([0, 1, 2]);
    expect([analyser.engine, analyser.reason]).toEqual(["cpu", "lost"]);
    analyser.push(WINDOWS[3]); // on the CPU at once
    expect(indexes(out)).toEqual([0, 1, 2, 3]);
    gpu.restore();
    analyser.pump(); // the self-test runs again and passes
    expect([analyser.engine, analyser.reason]).toEqual(["gpu", null]);
    expect(gpu.selfTestCalls).toBe(2);
    analyser.push(WINDOWS[4]);
    analyser.pump();
    expect(gpu.dispatches.at(-1)).toEqual([4]);
  });

  test("more than 2 s of undelivered windows drops the oldest, reports it, and goes on after the gap", () => {
    const gpu = fakeGpuFft({ completeAfter: 1 });
    const { analyser, out, drops } = setup({ gpu, takeoverMs: Infinity });
    for (let i = 0; i < 173; i++) analyser.push(windowAt(i)); // 173 windows = 2.008 s, and no pump at all
    expect(drops).toEqual([{ frames: 1 }]);
    expect(analyser.stats.dropped).toBe(1);
    for (let i = 0; i < 20; i++) analyser.pump();
    expect(indexes(out)).toEqual(range(1, 173));
  });
});

test("destroy() stops all output and releases the GPU engine", () => {
  const gpu = fakeGpuFft({ completeAfter: 1 });
  const { analyser, out } = setup({ gpu });
  analyser.push(WINDOWS[0]);
  analyser.pump();
  analyser.destroy();
  analyser.pump();
  analyser.push(WINDOWS[1]);
  expect(out).toEqual([]);
  expect(gpu.destroyed).toBe(true);
});
