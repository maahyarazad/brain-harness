// The CPU reference for passes 1–3 (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §12). It plays
// the part of the blueprint's CPU version (BP §8) for the voxel-space columns: the GPU tests compare the shaders'
// output with it, and the jsdom tests check the binary search against a linear scan. Double precision throughout;
// the formulas are those of shaders/columns.frag.glsl, occlusion.frag.glsl and surface.frag.glsl.
import * as C from "./config.js";

/**
 * S(c, k) for one screen column: the row (px from the top) where depth step k of column c lands,
 * horizonRow − (height(x_c, z_k) − cameraY)·f / z_k, with the column's centre at (c + 0.5)·CELL px.
 * @param {object} config the dunes' constants (config.js)
 * @param {object} frame the Frame values (camera.frameValues): uPhase, uView, uCam, uAudio
 * @param {number} c the column
 */
export function columnRows(config, frame, c) {
  const [, , f, horizonRow] = frame.uView;
  const [cx, camY] = frame.uCam;
  const swell = frame.uAudio[2];
  const x = (c + 0.5) * config.CELL;
  const out = new Float64Array(config.STEPS);
  for (let k = 0; k < config.STEPS; k++) {
    const z = config.stepDepth(k);
    const xc = ((x - cx) * z) / f;
    let h = 0;
    for (let i = 0; i < 4; i++) h += config.W_AMP[i] * swell * Math.sin(frame.uPhase[i] + config.W_KX[i] * xc + config.W_KZ[i] * z);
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
