// New cells from the sound, on the processor paths (specs/010-studio-library-wiki/contracts/sound-version.md §2). The
// graphics paths are checked against these in gpu/inject.gpu.test.js.
import { expect, test, vi } from "vitest";
import life from "../../../studio/visualizations/life/index.js";
import grayScott from "../../../studio/visualizations/grayScott/index.js";
import { createModuleContext } from "../../../studio/core/moduleContext.js";
import { defaultsOf } from "../../../studio/core/knobs.js";
import { installCanvasStub } from "../canvasStub.js";
import { makeCanvas } from "../harness.js";

installCanvasStub();

function open(module, values) {
  const onInput = vi.fn();
  const handle = createModuleContext({ seed: 3, dpr: 1, gpuForced: "off", onInput });
  const base = defaultsOf(module);
  const inst = module.create(makeCanvas(), { ...base, seed: 3, values: { ...base.values, ...values } }, handle.ctx);
  return { inst, onInput, handle };
}
const at = (x, y, w, h) => ({ x: (x + 0.5) / w, y: (y + 0.5) / h });

test("Game of Life: the cells at the points are alive, all others as before, and nothing is stored", () => {
  const { inst, onInput } = open(life, { size: 40, density: 0.2 });
  const before = inst.__readState().slice();
  const cells = [[0, 0], [39, 29], [7, 11], [8, 11]];
  inst.inject([...cells.map(([x, y]) => at(x, y, 40, 30)), { x: -0.1, y: 0.5 }, { x: 0.5, y: 1 }, { x: 1.2, y: 0.2 }]);
  const expected = before.slice();
  for (const [x, y] of cells) expected[y * 40 + x] = 1;
  expect(inst.__readState()).toEqual(expected);
  expect(onInput).not.toHaveBeenCalled();
});

test("Reaction–diffusion: a spot as large as the pointer's, and the settings stay", () => {
  const { inst, onInput } = open(grayScott, { size: "128" });
  const before = inst.__readState();
  const v = before.v.slice();
  inst.inject([at(40, 30, 128, 96), { x: 0.5, y: -0.2 }, { x: 1, y: 0.5 }]);
  const after = inst.__readState();
  const spot = [];
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y <= 9) spot.push((30 + y) * 128 + 40 + x);
  for (const i of spot) v[i] = 0.5;
  expect(spot).toHaveLength(29);
  expect(after.v).toEqual(v);
  expect(spot.every((i) => after.u[i] === 0.25)).toBe(true);
  expect(onInput).not.toHaveBeenCalled();
  inst.destroy();
});
