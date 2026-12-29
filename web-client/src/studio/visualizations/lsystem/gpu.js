// The L-system on the graphics card (specs/006-sync-audio-visual/contracts/fractals-webgl2.md §3). The rewriting and the
// turtle stay on the processor: both are one long chain of steps, each depending on the last. What moves to the
// graphics card is the drawing, which was the cost: up to two million strokes on a 2D canvas become instanced quads,
// drawn in a few calls by shaders/segment.vert.glsl and segment.frag.glsl. The processor path (index.js) is the fallback
// and the oracle.
import SEGMENT_VERT from "./shaders/segment.vert.glsl?raw";
import SEGMENT_FRAG from "./shaders/segment.frag.glsl?raw";
import { parseRules, expandLSystem, turtleSegments, fitSegments, bucketShade, lineWidthFor, BUCKETS } from "./kernel.js";
import { staticGpuInstance } from "../_shared/staticGpu.js";
import { BG_RGB } from "../_shared/instance.js";

/** The most segments one draw call takes: about a frame of work for a modest graphics card. */
export const SEGMENTS_PER_DRAW = 250000;

const FILL = `uniform vec3 uColor;
varying vec2 vUv;
void main() { gl_FragColor = vec4(uColor, 1.0); }`;
const CORNERS = new Float32Array([0, 1, 2, 3, 4, 5]);

export function createLSystemGpu(canvas, gpu, config, ctx, { limit }) {
  const constants = `const int BUCKETS = ${BUCKETS};\n`;
  const prog = gpu.program("lsystem:segments", SEGMENT_FRAG, { glsl: 300, vertex: constants + SEGMENT_VERT, attributes: ["aCorner", "aSegment"] });
  const fill = gpu.program("lsystem:fill", FILL);
  const corners = gpu.buffer(CORNERS);
  const segments = gpu.buffer(new Float32Array(4), { dynamic: true });
  const background = BG_RGB.map((c) => c / 255);
  let drawn = 0;

  function* draw(cfg, { w, h, layer }) {
    const { axiom, rules, angle, depth, palette } = cfg.values;
    gpu.draw(fill, { uColor: background }, layer);
    drawn = 0;
    const parsed = parseRules(rules);
    if (!parsed.ok) return;
    const ex = expandLSystem(axiom, parsed.rules, depth, limit);
    if (ex.capped) ctx.reportNotice(`Depth capped at ${ex.depthReached} for these rules, to keep the drawing a safe size.`);
    yield 0.2;
    const segs = turtleSegments(ex.string, angle);
    const n = segs.length / 4;
    ctx.reportStats({ segments: n.toLocaleString() });
    if (!n) return;
    const { s, ox, oy } = fitSegments(segs, w, h);
    segments.update(segs);
    // The palette index of each run, as ctx.color(palette, shade) picks it.
    const shade = new Float32Array(BUCKETS);
    for (let b = 0; b < BUCKETS; b++) shade[b] = Math.max(0, Math.min(255, Math.round(bucketShade(b) * 255)));
    const uniforms = {
      uCanvas: [w, h],
      uOffset: [ox, oy],
      uScale: s,
      uHalf: lineWidthFor(s, ctx.dpr) / 2,
      uPer: { int: Math.ceil(n / BUCKETS) },
      uShade: shade,
      uPalette: gpu.paletteTexture(ctx.palette(palette)),
    };
    for (let first = 0; first < n; first += SEGMENTS_PER_DRAW) {
      const count = Math.min(SEGMENTS_PER_DRAW, n - first);
      gpu.draw(prog, { ...uniforms, uFirst: { int: first } }, layer, {
        blend: "alpha",
        instanced: {
          vertexCount: 6,
          instanceCount: count,
          attributes: [
            { buffer: corners, size: 1, divisor: 0 },
            { buffer: segments, size: 4, divisor: 1, offset: first * 16 },
          ],
        },
      });
      drawn = first + count;
      yield 0.2 + 0.8 * (drawn / n);
    }
  }

  return staticGpuInstance(canvas, gpu, config, ctx, draw, { debug: { drawn: () => drawn } });
}
