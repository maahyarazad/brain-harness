// The floating dust grains (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §11; BP §5.3). Pure: a
// few hundred motes (110–320, by canvas area) drift and bob above the dunes, simulated and projected on the CPU, then
// drawn by pass 6 with the same hide test as the particles. Each mote has a camera-relative position, a height above
// the sand, a drift velocity and a bobbing phase. Respawns take their randomness from the generator passed to step()
// (ctx.rng); the first placement, and the one after reset(), from a fresh generator of the seed.
import * as C from "./config.js";
import { createRng } from "../../core/rng.js";

/** Floats per mote in the projection: screen x, screen y (from the top), radius (px), alpha, kind, depth step. */
export const MOTE_FLOATS = 6;
const S = 9; // state floats per mote: x, z, height above the sand, vx, vz, bob phase, bob rate, age, size
const DEFAULT_HALF_WIDTH = 0.83; // the view cone for a 16:9 canvas, until setView() gives the real one
const SEED_SALT = 0x6d07e5;

/**
 * @param {{ motes: number } | number} counts how many motes (particleCounts(w, h) or a number)
 * @param {number} [seed]
 * @param {{ width: number, focal: number }} [view] the projection (camera.createView), for the view cone
 */
export function createMotes(counts, seed = 0, view = null) {
  const count = typeof counts === "number" ? counts : counts.motes;
  const state = new Float64Array(count * S);
  const out = new Float32Array(count * MOTE_FLOATS);
  let halfWidth = view ? (0.5 * view.width) / view.focal : DEFAULT_HALF_WIDTH;

  /** A new mote: evenly in inverse depth between `zNear` and MOTE_Z_MAX, anywhere across the view cone. */
  function spawn(i, rng, zNear) {
    const o = i * S;
    const z = 1 / (1 / zNear + (1 / C.MOTE_Z_MAX - 1 / zNear) * rng());
    state[o] = (2 * rng() - 1) * halfWidth * z;
    state[o + 1] = z;
    state[o + 2] = C.MOTE_HEIGHT_MIN + C.MOTE_HEIGHT_RANGE * rng();
    const a = 2 * Math.PI * rng();
    const v = C.MOTE_DRIFT * rng();
    state[o + 3] = v * Math.cos(a);
    state[o + 4] = v * Math.sin(a);
    state[o + 5] = 2 * Math.PI * rng();
    state[o + 6] = C.MOTE_BOB_RATE * (0.5 + rng());
    state[o + 7] = 0;
    state[o + 8] = 0.6 + 0.8 * rng();
  }

  function place() {
    const rng = createRng((seed ^ SEED_SALT) >>> 0);
    for (let i = 0; i < count; i++) {
      spawn(i, rng, C.MOTE_Z_MIN);
      state[i * S + 7] = C.MOTE_FADE_S; // the first ones are already there: no fade-in
    }
  }
  place();

  return {
    get count() {
      return count;
    },
    /** One fixed step: drift, bob, and move by the camera's travel. A mote the camera passed, or one that left the view, respawns far ahead and fades in. */
    step(camera, rng, dt = C.DT) {
      for (let i = 0; i < count; i++) {
        const o = i * S;
        state[o] += state[o + 3] * dt - camera.dX;
        state[o + 1] += state[o + 4] * dt - camera.dZ;
        state[o + 5] += state[o + 6] * dt;
        state[o + 7] += dt;
        const x = state[o];
        const z = state[o + 1];
        if (z < C.MOTE_Z_MIN) spawn(i, rng, 0.6 * C.MOTE_Z_MAX); // flown past: a new one far ahead
        else if (z > C.MOTE_Z_MAX || Math.abs(x) > (halfWidth + C.VIEW_MARGIN) * z) spawn(i, rng, C.MOTE_Z_MIN);
      }
    },
    /**
     * Each mote on screen (MOTE_FLOATS floats each): screen x and y, radius, alpha, kind (2 farther than MOTE_NEAR,
     * 3 nearer) and depth step. Fills and returns `into` (the motes' own array by default).
     */
    project(camera, v, into = out) {
      const f = v.focal;
      const camY = camera.height;
      const minRadius = C.MOTE_MIN_RADIUS * (v.dpr ?? 1);
      for (let i = 0; i < count; i++) {
        const o = i * S;
        const x = state[o];
        const z = state[o + 1];
        const y = camera.heightAt(x, z) + state[o + 2] + C.MOTE_BOB * Math.sin(state[o + 5]);
        const fadeIn = Math.min(1, state[o + 7] / C.MOTE_FADE_S);
        const farFade = Math.min(1, Math.max(0, (C.MOTE_Z_MAX - z) / (0.25 * C.MOTE_Z_MAX)));
        const p = i * MOTE_FLOATS;
        into[p] = v.cx + (x * f) / z;
        into[p + 1] = v.horizon - ((y - camY) * f) / z;
        into[p + 2] = Math.max((C.MOTE_SIZE * state[o + 8] * f) / z, minRadius);
        into[p + 3] = C.MOTE_ALPHA * fadeIn * farFade;
        into[p + 4] = z > C.MOTE_NEAR ? 2 : 3;
        into[p + 5] = Math.min(C.STEPS - 1, Math.max(0, Math.floor(C.depthStep(z))));
      }
      return into;
    },
    /** A mote's camera-relative position and height above the sand (for tests and the debug readers). */
    mote(i) {
      const o = i * S;
      return { x: state[o], z: state[o + 1], height: state[o + 2] };
    },
    /** Every mote's state, a copy: to come back to it, or to give it to another set of the same size (the GPU tests compare like with like). */
    snapshot() {
      return state.slice();
    },
    restore(s) {
      state.set(s);
    },
    /** The view cone for respawns, after a resize. */
    setView(v) {
      halfWidth = (0.5 * v.width) / v.focal;
    },
    /** Back to the seed's first placement, from a fresh generator of the seed (not ctx.rng). */
    reset() {
      place();
    },
  };
}
