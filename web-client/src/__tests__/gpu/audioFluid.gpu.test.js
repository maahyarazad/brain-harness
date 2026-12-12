// The audio-reactive fluid on a real WebGL implementation, driven by fixture feature frames through a stub
// session (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §8; tasks T046, T119). The stub goes in
// through the shared audio controller's `createSession`, as the real session does.
import { afterEach, expect, test } from "vitest";
import audioFluid from "../../studio/visualizations/audioFluid/index.js";
import { createAudioFluidInstance, withFluidValues } from "../../studio/visualizations/audioFluid/instance.js";
import { createFluidInstance } from "../../studio/visualizations/fluid/gpu.js";
import { createAudioController } from "../../studio/audio/audioController.js";
import { openGpu } from "../../studio/visualizations/_shared/gpu/index.js";
import { defaultsOf, validateConfig } from "../../studio/core/knobs.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";

const module = audioFluid; // no presets, no sweep, no Quality: the palette is its only setting
let live = [];

const silent = () => ({ timestamp: 0, spectrum: new Array(32).fill(0), bass: 0, mid: 0, treble: 0, power: 0, centroid: 0, onset: false, voice: 0, voiceActive: false, voiceOnset: false });
/** A loud voice (the visualization reacts to voice only). */
const loud = (o = {}) => ({ timestamp: 0, spectrum: new Array(32).fill(1), bass: 1, mid: 1, treble: 1, power: 1, centroid: 3000, onset: false, voice: 1, voiceActive: true, voiceOnset: false, ...o });

/** A session stub that hands out whatever frames the test queues. */
function stubSessionFactory() {
  const state = { queue: [] };
  const factory = (opts) => ({
    kind: opts.kind,
    label: "fixture",
    state: "playing",
    delay: 0.25,
    latencyMs: 0,
    framesPerSecond: 86,
    start() {},
    stop() {
      this.state = "stopped";
    },
    pause() {},
    play() {},
    retry() {},
    takeDue: () => state.queue.splice(0),
    pump() {},
    analysis: { engine: "cpu", reason: "no-gpu", analysed: 0, onGpu: 0, onCpu: 0, inFlight: 0, dropped: 0, takeovers: 0 },
    store: null,
  });
  return { factory, state };
}

function start(values = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 192;
  const base = defaultsOf(module);
  const cfg = validateConfig(module, { ...base, seed: 1, values: { ...base.values, ...values } }).config;
  const handle = createModuleContext({ seed: 1, dpr: 1 });
  const gpu = openGpu(canvas, { need: ["halfFloatTarget"], ctx: handle.ctx });
  expect(gpu, "this browser can run the fluid").toBeTruthy();
  const fluid = createFluidInstance(canvas, gpu, withFluidValues(cfg), handle.ctx, { opening: false });
  const { factory, state } = stubSessionFactory();
  const deps = { AudioContext: class {}, AudioWorkletNode: class {} };
  const controller = createAudioController({ ctx: handle.ctx, deps, createSession: factory, analysisGpu: gpu, readAddress: () => "" });
  const inst = createAudioFluidInstance({ config: cfg, ctx: handle.ctx, fluid, controller });
  inst.action("mic"); // a source is active, so the demonstration pulse stops
  live.push({ inst, handle });
  /** One animation frame: the frames due now, a step, a render. */
  const frame = (frames = []) => {
    state.queue.push(...frames);
    inst.step();
    inst.render();
  };
  const dye = () => inst.__debug.fluid.readState();
  return { inst, frame, dye };
}

afterEach(() => {
  for (const { inst, handle } of live) {
    inst.destroy();
    handle.dispose();
  }
  live = [];
});

function totals({ dye, dyeSize }) {
  let all = 0;
  let lower = 0;
  for (let y = 0; y < dyeSize.h; y++) {
    for (let x = 0; x < dyeSize.w; x++) {
      const i = (y * dyeSize.w + x) * 4;
      const v = dye[i] + dye[i + 1] + dye[i + 2];
      all += v;
      if (y < dyeSize.h / 2) lower += v; // the texture's rows count up from the bottom
    }
  }
  return { all, lower };
}

test("a syllable starting puts ink in the lower half; silence adds none", () => {
  const { frame, dye } = start();
  for (let i = 0; i < 10; i++) frame([silent()]);
  const quiet = totals(dye());
  frame([loud({ voiceOnset: true, mid: 0, treble: 0 })]);
  const after = totals(dye());
  expect(after.lower).toBeGreaterThan(3 * quiet.lower + 1e-3);
});

test("after 4 s of silence (no voice) the ink has faded below 20% of its peak", () => {
  const { frame, dye } = start();
  let peak = 0;
  for (let i = 0; i < 60; i++) {
    frame([loud({ voiceOnset: i % 15 === 0 })]);
    peak = Math.max(peak, totals(dye()).all);
  }
  for (let i = 0; i < 240; i++) frame([silent()]);
  expect(totals(dye()).all).toBeLessThan(0.2 * peak);
});

test("a loud voice for 600 steps stays finite", () => {
  const { frame, dye } = start();
  for (let i = 0; i < 600; i++) frame([loud({ voiceOnset: i % 10 === 0 })]);
  const { dye: d, velocity } = dye();
  for (const arr of [d, velocity]) expect(arr.findIndex((v) => !Number.isFinite(v))).toBe(-1);
});
