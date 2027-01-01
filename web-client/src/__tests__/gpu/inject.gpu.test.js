// New cells from the sound: the graphics card's Game of Life and Reaction–diffusion get the same ones as the processor's
// (specs/010-studio-library-wiki/contracts/sound-version.md §2).
import { afterEach, expect, test, vi } from "vitest";
import life from "../../studio/visualizations/life/index.js";
import grayScott from "../../studio/visualizations/grayScott/index.js";
import { configFor, finish, runGpu, runProcessor } from "./gpuHarness.js";

const runs = [];
afterEach(() => runs.splice(0).forEach(finish));
const both = (module, config, ctxOptions) => [runGpu, runProcessor].map((run) => {
  const r = run(module, config, { ctxOptions });
  runs.push(r);
  return r.inst;
});
// Two corners, neighbors, the same place twice, and outside.
const POINTS = [[0, 0], [0.999, 0.999], [0.31, 0.4], [0.3167, 0.4], [0.31, 0.4], [0.7, 0.02]].map(([x, y]) => ({ x, y })).concat({ x: -0.01, y: 0.5 }, { x: 0.5, y: 1 });

test("Game of Life: the same cells at once, and the same life after them; nothing is read back or stored", () => {
  const onInput = vi.fn();
  const [gpu, cpu] = both(life, configFor(life, null, 9), { onInput });
  expect([gpu.path, cpu.path]).toEqual(["gpu", undefined]);
  const before = gpu.__debug.readState().reduce((n, x) => n + x, 0);
  const readback = vi.spyOn(gpu.__debug.gpu, "readback");
  for (const inst of [gpu, cpu]) inst.inject(POINTS);
  expect(readback).not.toHaveBeenCalled();
  expect(gpu.__debug.readState()).toEqual(cpu.__readState());
  expect(gpu.__debug.readState().reduce((n, x) => n + x, 0)).toBeGreaterThan(before);
  for (let i = 0; i < 50; i++) for (const inst of [gpu, cpu]) inst.step();
  for (const inst of [gpu, cpu]) inst.inject(POINTS);
  expect(gpu.__debug.readState()).toEqual(cpu.__readState());
  expect(onInput).not.toHaveBeenCalled();
});

test("Reaction–diffusion: the same spots, and nothing is read back", () => {
  const [gpu, cpu] = both(grayScott, configFor(grayScott, null, 9, { size: "128" }));
  const readback = vi.spyOn(gpu.__debug.gpu, "readback");
  for (const inst of [gpu, cpu]) inst.inject(POINTS);
  gpu.render();
  expect(readback).not.toHaveBeenCalled();
  const a = gpu.__debug.readState();
  const b = cpu.__readState();
  let worst = 0;
  for (let i = 0; i < a.v.length; i++) worst = Math.max(worst, Math.abs(a.v[i] - b.v[i]), Math.abs(a.u[i] - b.u[i]));
  expect(worst).toBeLessThan(1e-6);
  gpu.step();
  expect(gpu.__debug.readState().iterations).toBe(8);
});
