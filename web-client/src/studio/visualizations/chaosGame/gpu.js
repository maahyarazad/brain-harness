// The chaos game on the graphics card (specs/006-sync-audio-visual/contracts/fractals-webgl2.md §2): 65,536 walkers
// at once, moved by shaders/step.frag.glsl and counted by the shared engine (_shared/ifs/ifsGpu.js). The box, the
// targets, the number of points and the colors are the processor path's (index.js), which is the fallback.
import STEP from "./shaders/step.frag.glsl?raw";
import { polygonCorners } from "./kernel.js";
import { createIfsGpu, burnInFor, nextRounds } from "../_shared/ifs/ifsGpu.js";
import { staticGpuInstance } from "../_shared/staticGpu.js";
import { fitAspect } from "../_shared/instance.js";
import { createRng } from "../../core/rng.js";

const RULES = { none: 0, "not-same": 1, "not-neighbor": 2 };
/** The processor path's walker starts at the box's center and skips its first 21 points. */
export const SKIPPED = 21;

export function createChaosGameGpu(canvas, gpu, config, ctx) {
  const ifs = createIfsGpu(gpu, { name: "chaos", step: STEP });

  function* draw(cfg, { w, h, layer }) {
    const { corners, ratio, points, restriction, includeCenter, palette } = cfg.values;
    ifs.clear(layer);
    const box = fitAspect(w, h, 1);
    const size = Math.floor(box.w);
    if (size < 1) return;
    const targets = polygonCorners(corners);
    if (includeCenter) targets.push([0.5, 0.52]);
    const flat = new Float32Array(22);
    targets.forEach(([x, y], i) => {
      flat[2 * i] = x;
      flat[2 * i + 1] = y;
    });
    // Choices per step: every target, or (counting low) two fewer under a corner rule. A jump leaves a walker 1 − ratio
    // of its distance to the fractal.
    const choices = Math.max(2, targets.length - (restriction === "none" ? 0 : 2));
    ifs.begin({
      w: size,
      h: size,
      points: Math.max(0, points - SKIPPED),
      start: [0.5, 0.5],
      burnIn: burnInFor(new Array(choices).fill(1 / choices), { contraction: 1 - ratio, pixels: size }),
      map: [size, 0, size, 0],
      seed: Math.floor(createRng(cfg.seed)() * 2147483647),
      uniforms: { uTargets: flat, uTargetCount: { int: targets.length }, uCorners: { int: corners }, uRatio: ratio, uRule: { int: RULES[restriction] ?? 0 } },
    });
    const origin = [Math.floor(box.x), h - Math.floor(box.y) - size];
    const lut = ctx.palette(palette);
    // Rounds of 65,536 points per frame, as many as the card keeps up with.
    let rounds = 1;
    while (!ifs.done) {
      const p = ifs.advance(rounds);
      ifs.tone(layer, { origin, palette: lut, gamma: 0.6 });
      rounds = nextRounds(rounds, yield p);
    }
  }

  return staticGpuInstance(canvas, gpu, config, ctx, draw, { debug: { ifs } });
}
