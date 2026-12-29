// The dunes' camera (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §10, data-model.md §4.4; BP §7).
// Pure: the flight along +z, its speed eased toward the drive's, the four wave phases at the camera reduced to
// [0, 2π) in double precision every step (a 32-bit sin() would lose accuracy after hours of flight), and the
// 128-byte Frame block every dunes program reads. The camera glides over the dunes: its height follows the sand
// just ahead, so it never flies into a crest.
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
export const CALM_DRIVE = Object.freeze({ speed: C.CALM_SPEED, lift: 0.05, burst: 0, sparkle: 0, swell: 1, tint: 0.5, bands: new Float32Array(C.BANDS), voiced: false });

/**
 * @param {object} [config] the dunes' constants (config.js)
 * @param {number} [seed] where the flight starts
 */
export function createCamera(config = C, seed = 0) {
  const { W_KX, W_KZ, W_SPEED, W_AMP } = config;
  let x;
  let z;
  let t;
  let speed;
  let dX;
  let dZ;
  let step;
  let swell;
  let follow;

  /** The terrain's height at the camera-relative point (px, pz), with the current swell (as common.glsl's terrain()). */
  function heightAt(px, pz) {
    let h = 0;
    for (let i = 0; i < 4; i++) h += W_AMP[i] * swell * Math.sin(W_KX[i] * (x + px) + W_KZ[i] * (z + pz) + W_SPEED[i] * t);
    return h;
  }

  /** The highest sand just ahead, which the camera's height follows. */
  function followTarget() {
    let m = -Infinity;
    for (const a of config.FOLLOW_AHEAD) m = Math.max(m, heightAt(0, a));
    return m;
  }

  function reset() {
    const r = createRng((seed ^ 0x0d0e5eed) >>> 0);
    x = (r() - 0.5) * 2000;
    z = r() * 2000;
    t = 0;
    speed = config.CALM_SPEED;
    dX = 0;
    dZ = 0;
    step = 0;
    swell = 1;
    follow = followTarget();
  }
  reset();

  const cam = {
    /** One fixed step: the speed eases toward the drive's, the camera moves along +z, the height follows the sand. */
    advance(drive, dt = config.DT) {
      speed += (drive.speed - speed) * (1 - Math.exp(-dt / config.SPEED_EASE_S));
      dX = 0;
      dZ = speed * dt;
      z += dZ;
      t += dt;
      step += 1;
      swell = drive.swell;
      follow += (followTarget() - follow) * (1 - Math.exp(-dt / config.FOLLOW_EASE_S));
    },
    /** The four wave phases at the camera, each reduced to [0, 2π) in double precision. */
    get phases() {
      return [0, 1, 2, 3].map((i) => reducePhase(W_KX[i] * x + W_KZ[i] * z + W_SPEED[i] * t));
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
    get t() {
      return t;
    },
    set t(v) {
      t = v;
    },
    get speed() {
      return speed;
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
    get swell() {
      return swell;
    },
    /** The camera's height above the dunes' mean level. */
    get height() {
      return config.CAMERA_HEIGHT + config.FOLLOW_GAIN * follow;
    },
    heightAt,
    /** The camera's whole state, to come back to it or give it to another camera (the GPU tests compare like with like). */
    snapshot() {
      return { x, z, t, speed, dX, dZ, step, swell, follow };
    },
    restore(s) {
      ({ x, z, t, speed, dX, dZ, step, swell, follow } = s);
    },
    /**
     * The first depth step at which the highest possible sand (Σ W_AMP × swell) can project above the bottom edge
     * (row < height); STEPS when none can. Nearer steps are never visible, so passes 2 and 3 start here.
     */
    firstUsefulStep(view, s = swell) {
      const hmax = W_AMP.reduce((a, b) => a + b, 0) * s;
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
        uAnim: [drive.lift, 0, cam.firstUsefulStep(view, drive.swell), config.DT],
        uDelta: [dX, dZ, view.surfW, view.surfH],
        uCanvas: [view.width, view.height, 0, 0],
        uInts: [step >>> 0, frameSeed >>> 0, 0, 0],
        uAudio: [drive.burst, drive.sparkle, drive.swell, drive.tint],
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
