// The dunes' camera (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §10, data-model.md §4.4; BP §7).
// Pure: a steady flight along +z at one height (specs/007-kaleidoscope-random, FR-011, FR-012: no sound reaches
// it), the four wave phases at the camera reduced to [0, 2π) in double precision every step (a 32-bit sin() would
// lose accuracy after hours of flight), and the 128-byte Frame block every dunes program reads.
import * as C from "./config.js";
import { createRng } from "../../core/rng.js";

const TAU = 2 * Math.PI;
/** A phase reduced to [0, 2π), in double precision. */
export const reducePhase = (a) => ((a % TAU) + TAU) % TAU;

/** The projection for a canvas: focal length, horizon row, principal point, and the S/OCC/SURF sizes. */
export function createView(width, height, dpr = 1) {
  const tanHalf = Math.tan((C.FOV_Y * Math.PI) / 360);
  return {
    width,
    height,
    dpr,
    tanHalf,
    focal: height / 2 / tanHalf,
    horizon: C.HORIZON_FRAC * height,
    cx: width / 2,
    surfW: Math.ceil(width / C.CELL),
    surfH: Math.ceil(height / C.CELL),
  };
}

/** The block's byte offsets (std140: eight vec4s). */
export const FRAME_OFFSETS = Object.freeze({ uPhase: 0, uView: 16, uCam: 32, uAnim: 48, uDelta: 64, uCanvas: 80, uInts: 96, uAudio: 112 });
export const FRAME_BYTES = 128;

/** The Frame block's values as numbers, from a packed block (what the shaders see: float32, and uint32 for uInts). */
export function decodeFrame(buffer) {
  const f = new Float32Array(buffer);
  const u = new Uint32Array(buffer);
  const vec = (byte) => Array.from(f.subarray(byte / 4, byte / 4 + 4));
  return {
    uPhase: vec(0),
    uView: vec(16),
    uCam: vec(32),
    uAnim: vec(48),
    uDelta: vec(64),
    uCanvas: vec(80),
    uInts: Array.from(u.subarray(24, 28)),
    uAudio: vec(112),
  };
}

/** A calm drive, for the frames before the first step. */
export const CALM_DRIVE = Object.freeze({ lift: 0.05, burst: 0, sparkle: 0, bands: new Float32Array(C.BANDS), voiced: false });

/**
 * @param {object} [config] the dunes' constants (config.js)
 * @param {number} [seed] where the flight starts
 */
export function createCamera(config = C, seed = 0) {
  const { W_KX, W_KZ, W_AMP } = config;
  let x;
  let z;
  let dX;
  let dZ;
  let step;

  /** The terrain's height at the camera-relative point (px, pz), as common.glsl's terrain(). */
  function heightAt(px, pz) {
    let h = 0;
    for (let i = 0; i < 4; i++) h += W_AMP[i] * Math.sin(W_KX[i] * (x + px) + W_KZ[i] * (z + pz));
    return h;
  }

  function reset() {
    const r = createRng((seed ^ 0x0d0e5eed) >>> 0);
    x = (r() - 0.5) * 2000;
    z = r() * 2000;
    dX = 0;
    dZ = 0;
    step = 0;
  }
  reset();

  const cam = {
    /** One fixed step of the steady flight along +z. */
    advance(dt = config.DT) {
      dX = 0;
      dZ = config.LANDSCAPE_SPEED * dt;
      z += dZ;
      step += 1;
    },
    /** The four wave phases at the camera, each reduced to [0, 2π) in double precision. */
    get phases() {
      return [0, 1, 2, 3].map((i) => reducePhase(W_KX[i] * x + W_KZ[i] * z));
    },
    get x() {
      return x;
    },
    set x(v) {
      x = v;
    },
    get z() {
      return z;
    },
    set z(v) {
      z = v;
    },
    get dX() {
      return dX;
    },
    get dZ() {
      return dZ;
    },
    get step() {
      return step;
    },
    /** The camera's height above the dunes' mean level: always the same, so the view never bobs. */
    get height() {
      return config.CAMERA_HEIGHT;
    },
    heightAt,
    /** The camera's whole state, to come back to it or give it to another camera (the GPU tests compare like with like). */
    snapshot() {
      return { x, z, dX, dZ, step };
    },
    restore(s) {
      ({ x, z, dX, dZ, step } = s);
    },
    /**
     * The first depth step at which the highest possible sand (Σ W_AMP) can project above the bottom edge
     * (row < height); STEPS when none can. Nearer steps are never visible, so passes 2 and 3 start here.
     */
    firstUsefulStep(view) {
      const hmax = W_AMP.reduce((a, b) => a + b, 0);
      const drop = cam.height - hmax;
      if (drop <= 0) return 0;
      const rowAt = (k) => view.horizon + (drop * view.focal) / C.stepDepth(k);
      const zMin = (drop * view.focal) / (view.height - view.horizon); // visible only beyond this depth
      let k = zMin < C.Z_NEAR ? 0 : Math.max(0, Math.floor(C.depthStep(zMin)) + 1);
      k = Math.min(k, C.STEPS);
      while (k > 0 && rowAt(k - 1) < view.height) k--; // rounding near a step boundary
      while (k < C.STEPS && !(rowAt(k) < view.height)) k++;
      return k;
    },
    /** The Frame block's values in double precision (reference.js uses them as the shaders do). */
    frameValues(view, drive = CALM_DRIVE, frameSeed = seed) {
      return {
        uPhase: cam.phases,
        uView: [view.width, view.height, view.focal, view.horizon],
        uCam: [view.cx, cam.height, view.tanHalf, view.dpr],
        uAnim: [drive.lift, 0, cam.firstUsefulStep(view), config.DT],
        uDelta: [dX, dZ, view.surfW, view.surfH],
        uCanvas: [view.width, view.height, 0, 0],
        uInts: [step >>> 0, frameSeed >>> 0, 0, 0],
        uAudio: [drive.burst, drive.sparkle, 0, 0],
      };
    },
    /** The 128-byte std140 Frame block (binding 0), through Float32Array and Uint32Array views of one buffer. */
    packFrame(view, drive = CALM_DRIVE, frameSeed = seed, into = new ArrayBuffer(FRAME_BYTES)) {
      const v = cam.frameValues(view, drive, frameSeed);
      const f = new Float32Array(into);
      const u = new Uint32Array(into);
      for (const [name, byte] of Object.entries(FRAME_OFFSETS)) {
        if (name === "uInts") u.set(v.uInts, byte / 4);
        else f.set(v[name], byte / 4);
      }
      return into;
    },
    reset,
  };
  return cam;
}
