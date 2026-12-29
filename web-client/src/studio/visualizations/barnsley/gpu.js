// The Barnsley fern on the graphics card (specs/006-sync-audio-visual/contracts/fractals-webgl2.md §2): 65,536 walkers
// at once, moved by shaders/step.frag.glsl and counted by the shared engine (_shared/ifs/ifsGpu.js). The box, the
// maps, the number of points and the colors are the processor path's (index.js), which is the fallback.
import STEP from "./shaders/step.frag.glsl?raw";
import { MAPS, BOUNDS, normalizeWeights } from "./kernel.js";
import { createIfsGpu, burnInFor, nextRounds } from "../_shared/ifs/ifsGpu.js";
import { staticGpuInstance } from "../_shared/staticGpu.js";
import { fitAspect } from "../_shared/instance.js";
import { createRng } from "../../core/rng.js";

const FLAT_MAPS = new Float32Array(MAPS.flat());

export function createBarnsleyGpu(canvas, gpu, config, ctx) {
  const ifs = createIfsGpu(gpu, { name: "fern", step: STEP });

  function* draw(cfg, { w, h, layer }) {
    const { w1, w2, w3, w4, points, palette } = cfg.values;
    ifs.clear(layer);
    const aspect = (BOUNDS.maxX - BOUNDS.minX) / (BOUNDS.maxY - BOUNDS.minY);
    const box = fitAspect(w, h * 0.96, aspect);
    const bw = Math.max(1, Math.floor(box.w));
    const bh = Math.max(1, Math.floor(box.h));
    const p = normalizeWeights([w1, w2, w3, w4]);
    // kernel.js fernPoints: column floor((x − minX)·sx), row from the top floor(bh − 1 − (y − minY)·sy).
    const sx = (bw - 1) / (BOUNDS.maxX - BOUNDS.minX);
    const sy = (bh - 1) / (BOUNDS.maxY - BOUNDS.minY);
    ifs.begin({
      w: bw,
      h: bh,
      points,
      // (0, 0) is on the fern (map 1 keeps it there), so the walkers only need to spread apart.
      start: [0, 0],
      burnIn: burnInFor(p),
      map: [sx, -BOUNDS.minX * sx, -sy, bh - 1 + BOUNDS.minY * sy],
      seed: Math.floor(createRng(cfg.seed)() * 2147483647),
      uniforms: { uMaps: FLAT_MAPS, uCum: [p[0], p[0] + p[1], p[0] + p[1] + p[2]] },
    });
    const origin = [Math.floor(box.x), h - Math.floor(box.y + h * 0.02) - bh];
    const lut = ctx.palette(palette);
    // Rounds of 65,536 points per frame, as many as the card keeps up with.
    let rounds = 1;
    while (!ifs.done) {
      const done = ifs.advance(rounds);
      ifs.tone(layer, { origin, palette: lut, gamma: 0.45 });
      rounds = nextRounds(rounds, yield done);
    }
  }

  return staticGpuInstance(canvas, gpu, config, ctx, draw, { debug: { ifs } });
}
