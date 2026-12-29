// The CPU reference for passes 1–3, and for how a grain hops (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §12). It plays
// the part of the blueprint's CPU version (BP §8) for the voxel-space columns: the GPU tests compare the shaders'
// output with it, and the jsdom tests check the binary search against a linear scan. Double precision throughout;
// the formulas are those of shaders/columns.frag.glsl, occlusion.frag.glsl and surface.frag.glsl.
import * as C from "./config.js";

/**
 * S(c, k) for one screen column: the row (px from the top) where depth step k of column c lands,
 * horizonRow − (height(x_c, z_k) − cameraY)·f / z_k, with the column's centre at (c + 0.5)·CELL px.
 * @param {object} config the dunes' constants (config.js)
 * @param {object} frame the Frame values (camera.frameValues): uPhase, uView, uCam
 * @param {number} c the column
 */
export function columnRows(config, frame, c) {
  const [, , f, horizonRow] = frame.uView;
  const [cx, camY] = frame.uCam;
  const x = (c + 0.5) * config.CELL;
  const out = new Float64Array(config.STEPS);
  for (let k = 0; k < config.STEPS; k++) {
    const z = config.stepDepth(k);
    const xc = ((x - cx) * z) / f;
    let h = 0;
    for (let i = 0; i < 4; i++) h += config.W_AMP[i] * Math.sin(frame.uPhase[i] + config.W_KX[i] * xc + config.W_KZ[i] * z);
    out[k] = horizonRow - ((h - camY) * f) / z;
  }
  return out;
}

/**
 * OCC for one column: the running minimum of the rows from step `first` (the first useful step) on. Steps before
 * it hold ROW_MAX ("below everything"), as the occlusion pass writes them.
 */
export function horizon(rows, first = 0) {
  const out = new Float64Array(rows.length);
  let m = C.ROW_MAX;
  for (let k = 0; k < rows.length; k++) {
    if (k >= first) m = Math.min(m, rows[k]);
    out[k] = m;
  }
  return out;
}

/**
 * The depth step pixel row y shows: the first k with OCC(k) ≤ y, by the surface pass's binary search of
 * SEARCH_PROBES probes from step `lo` (OCC never increases with k); −1 for sky.
 */
export function surfaceStep(horizonRows, y, lo = 0) {
  let hi = horizonRows.length - 1;
  if (lo > hi || horizonRows[hi] > y) return -1;
  for (let i = 0; i < C.SEARCH_PROBES; i++) {
    if (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (horizonRows[mid] <= y) hi = mid;
      else lo = mid + 1;
    }
  }
  return hi;
}

/** The same by walking every step: the definition the binary search must match. */
export function surfaceStepLinear(horizonRows, y) {
  for (let k = 0; k < horizonRows.length; k++) if (horizonRows[k] <= y) return k;
  return -1;
}

/** A screen row as 16-bit fixed point (BP §7): [high byte, low byte] of (px + ROW_OFFSET)·ROW_SCALE, rounded. */
export function encodeRow(px) {
  const v = Math.min(65535, Math.max(0, Math.floor((px + C.ROW_OFFSET) * C.ROW_SCALE + 0.5)));
  const hi = Math.floor(v / 256);
  return [hi, v - hi * 256];
}

/** The row stored by encodeRow, from its two bytes. */
export function decodeRow(r, g) {
  return (r * 256 + g) / C.ROW_SCALE - C.ROW_OFFSET;
}

const bits = new DataView(new ArrayBuffer(4));
/** pcg() and rand01() of shaders/common.glsl, in 32-bit integers. */
function pcg(v) {
  const state = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const word = Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}
const rand01 = (a, b, c) => (pcg((a ^ pcg((b ^ pcg(c)) >>> 0)) >>> 0) >>> 8) / 16777216;
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One grain in BASS_EVERY follows the bass, as isBassGrain() in shaders/common.glsl. */
export const isBassGrain = (index) => index % C.BASS_EVERY === 0;

/**
 * How far a grain has hopped above its resting height, as grainHop() in shaders/common.glsl.
 * @param {number[]} levels bass, middle, treble (0–1)
 */
export function grainHop(z, seed, age, bassGrain, levels) {
  bits.setFloat32(0, seed);
  const key = bits.getUint32(0);
  const pick = rand01(key, 0, 2);
  const half = 0.5 * C.GROUP_BLEND;
  const far = smoothstep(C.MID_END - half, C.MID_END + half, z);
  const mid = smoothstep(C.NEAR_END - half, C.NEAR_END + half, z) * (1 - far);
  const group = bassGrain ? [1, 0, 0] : [0, pick < C.MID_SHARE ? mid : 0, pick < C.TREBLE_SHARE ? far : 0];
  const phase = rand01(key, 0, 3);
  let hop = 0;
  for (let g = 0; g < 3; g++) {
    const p = (C.HOP_RATE[g] * age + phase) % 1;
    hop += group[g] * levels[g] * C.HOP_HEIGHT[g] * 4 * p * (1 - p);
  }
  return hop * (0.4 + 0.6 * rand01(key, 0, 4));
}
