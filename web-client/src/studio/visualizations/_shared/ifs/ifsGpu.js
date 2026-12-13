// An iterated function system (the chaos game, the Barnsley fern) on the graphics card
// (specs/006-sync-audio-visual/contracts/fractals-webgl2.md §2).
//
// The processor path follows one point for hundreds of thousands of steps and counts the pixels it lands on. Here up
// to 65,536 points (walkers) move at once, each a chain of its own, and their counts add up to the same picture:
//   1. step: the module's fragment shader moves every walker by one random map (a state texture, x, y, last map);
//   2. splat: every walker adds 1 to the count of its pixel (points, additive blending into a 32-bit float target);
//   3. after the last round, or whenever the picture is shown: the largest count, by repeated 2 × 2 passes (max), then
//      the colors (tone), with the processor path's formula.
// The walkers first take `burnIn` steps without counting: to reach the fractal, and to spread apart, since they all
// start from the same point and their random numbers only make them differ step by step.
import HASH from "./shaders/hash.glsl?raw";
import SPLAT_VERT from "./shaders/splat.vert.glsl?raw";
import SPLAT_FRAG from "./shaders/splat.frag.glsl?raw";
import MAX_FRAG from "./shaders/max.frag.glsl?raw";
import TONE_FRAG from "./shaders/tone.frag.glsl?raw";
import { BG_RGB } from "../instance.js";

/** Walkers per row of the state texture. */
export const WALKER_COLUMNS = 256;
/** The most walkers: one round adds this many points. */
export const MAX_WALKERS = 65536;
/** Rounds per animation frame at most (2 million points). */
export const MAX_ROUNDS = 32;
/** Steps without counting that cost about as much as one round (a step is a pass over the walkers; a round adds the splat). */
const BURN_IN_PER_ROUND = 4;

/**
 * Rounds for the next chunk, from the rounds of the last and the frames it took (staticGpu.js): twice as many when it
 * was done by the next frame, half when it took more than two. A picture starts at one round, so the first chunk,
 * which runs inside create(), is small on any card.
 */
export function nextRounds(rounds, frames) {
  if (frames <= 1) return Math.min(MAX_ROUNDS, rounds * 2);
  if (frames > 2) return Math.max(1, Math.floor(rounds / 2));
  return rounds;
}

const FILL = `uniform vec4 uColor;
varying vec2 vUv;
void main() { gl_FragColor = uColor; }`;

/**
 * @param {object} gpu the toolkit (WebGL 2, caps.floatTarget and caps.floatBlend)
 * @param {{ name: string, step: string }} o `step`: the module's GLSL ES 3.00 fragment shader that moves every walker by
 *   one step; it is given `const int WALKER_COLUMNS` and hash.glsl first.
 */
export function createIfsGpu(gpu, { name, step }) {
  const constants = `const int WALKER_COLUMNS = ${WALKER_COLUMNS};\n`;
  const programs = {
    step: gpu.program(`${name}:step`, constants + HASH + step, { glsl: 300 }),
    splat: gpu.program("ifs:splat", SPLAT_FRAG, { glsl: 300, vertex: constants + SPLAT_VERT, attributes: ["aOne"] }),
    max: gpu.program("ifs:max", MAX_FRAG, { glsl: 300 }),
    tone: gpu.program("ifs:tone", TONE_FRAG, { glsl: 300 }),
    fill: gpu.program("ifs:fill", FILL),
  };
  const one = gpu.buffer(new Float32Array([0]));
  const background = BG_RGB.map((c) => c / 255);
  let walkers = null; // pair, WALKER_COLUMNS × rows
  let counts = null;
  const levels = []; // the max passes' targets, the last 1 × 1
  let job = null;

  const fill = (target, rgba) => gpu.draw(programs.fill, { uColor: rgba }, target);

  /** The background color over the whole of `target`. */
  function clear(target) {
    fill(target, [...background, 1]);
  }

  function sized(target, w, h, make) {
    if (!target) return make();
    if (target.w !== w || target.h !== h) gpu.resize(target, w, h);
    return target;
  }

  /**
   * Starts a picture of w × h pixels: the counts cleared, every walker at `start`, `burnIn` steps without counting,
   * then `points` points in all.
   *  - map [ax, bx, ay, by]: a walker at (x, y) counts in pixel column floor(ax·x + bx), row (from the top) floor(ay·y + by)
   *  - seed: 0 .. 2^31 − 1, from the studio seed
   *  - uniforms: the module's own, for its step shader
   */
  function begin({ w, h, points, start, burnIn, map, seed, uniforms }) {
    // Whole rows of walkers: no more than the points need, at least one row.
    const count = Math.min(MAX_WALKERS, Math.max(1, Math.ceil(points / WALKER_COLUMNS)) * WALKER_COLUMNS);
    const rows = count / WALKER_COLUMNS;
    walkers ??= gpu.pair({ w: WALKER_COLUMNS, h: rows, format: "rgba32f" });
    gpu.resize(walkers, WALKER_COLUMNS, rows);
    counts = sized(counts, w, h, () => gpu.target({ w, h, format: "rgba32f" }));
    let lw = w;
    let lh = h;
    let i = 0;
    while (lw > 1 || lh > 1) {
      lw = Math.ceil(lw / 2);
      lh = Math.ceil(lh / 2);
      levels[i] = sized(levels[i], lw, lh, () => gpu.target({ w: lw, h: lh, format: "rgba32f" }));
      i++;
    }
    levels.splice(i).forEach((t) => t.dispose());
    fill(counts, [0, 0, 0, 0]);
    fill(walkers.read, [start[0], start[1], -1, 0]);
    job = { w, h, points, walkers: count, burnIn, map, seed, uniforms, step: 0, plotted: 0 };
  }

  function stepAll() {
    gpu.draw(programs.step, { ...job.uniforms, uState: walkers.read, uSeed: { int: job.seed }, uStep: { int: job.step } }, walkers.write);
    walkers.swap();
    job.step += 1;
  }

  /**
   * Runs up to `rounds` rounds (one step of every walker, then their points counted), after what is left of the steps
   * without counting, BURN_IN_PER_ROUND of which take the place of a round. Returns the fraction of points counted.
   */
  function advance(rounds) {
    if (!job) return 1;
    let burn = rounds * BURN_IN_PER_ROUND;
    while (job.step < job.burnIn && burn > 0) {
      stepAll();
      burn--;
    }
    if (job.step < job.burnIn) return 0;
    for (let r = 0; r < rounds && job.plotted < job.points; r++) {
      stepAll();
      const n = Math.min(job.walkers, job.points - job.plotted);
      gpu.draw(programs.splat, { uState: walkers.read, uMap: job.map, uSize: [job.w, job.h] }, counts, {
        blend: "add",
        instanced: { mode: gpu.gl.POINTS, vertexCount: 1, instanceCount: n, attributes: [{ buffer: one, size: 1, divisor: 0 }] },
      });
      job.plotted += n;
    }
    return job.plotted / job.points;
  }

  /** The counts so far, colored into `target` with the box's bottom-left corner at `origin` (GL pixels). */
  function tone(target, { origin, palette, gamma }) {
    if (!job) return;
    let src = counts;
    for (const level of levels) {
      gpu.draw(programs.max, { uSrc: src, uSrcSize: [src.w, src.h] }, level);
      src = level;
    }
    gpu.draw(
      programs.tone,
      { uCounts: counts, uMax: src, uPalette: gpu.paletteTexture(palette), uOrigin: origin, uGamma: gamma, uBackground: background },
      target,
      { viewport: [origin[0], origin[1], job.w, job.h] },
    );
  }

  return {
    clear,
    begin,
    advance,
    tone,
    get done() {
      return !job || job.plotted >= job.points;
    },
    /** For tests: the walkers, burn-in, points counted so far, and the counts (row 0 at the bottom). */
    debug: () => ({
      walkers: job?.walkers ?? 0,
      burnIn: job?.burnIn ?? 0,
      plotted: job?.plotted ?? 0,
      readCounts: () => {
        const out = new Float32Array(counts.w * counts.h * 4);
        gpu.readback(counts, out);
        const c = new Float32Array(counts.w * counts.h);
        for (let i = 0; i < c.length; i++) c[i] = out[i * 4];
        return { w: counts.w, h: counts.h, counts: c };
      },
    }),
  };
}

/**
 * Steps without counting before a walker's points are counted: enough to spread the walkers apart (the number of
 * different paths grows as e^(entropy · steps) and must pass the number of walkers, with room to spare), and, for walkers
 * that start off the fractal, enough to reach it to within a quarter of a pixel at `contraction` per step.
 * @param {number[]} probabilities of the maps
 * @param {{ contraction?: number, pixels?: number }} [o]
 */
export function burnInFor(probabilities, { contraction = 0, pixels = 1 } = {}) {
  let entropy = 0;
  for (const p of probabilities) if (p > 0) entropy -= p * Math.log(p);
  const spread = entropy > 0 ? Math.ceil(Math.log(MAX_WALKERS * 1000) / entropy) : 400;
  const reach = contraction > 0 && contraction < 1 ? Math.ceil(Math.log(0.25 / Math.max(1, pixels)) / Math.log(contraction)) : 0;
  return Math.min(400, Math.max(32, spread, reach));
}
