// The CPU reference for passes 1–3 (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §12; task T130).
import { describe, expect, test } from "vitest";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { createCamera, createView, CALM_DRIVE } from "../../../studio/visualizations/audioDunes/camera.js";
import { columnRows, horizon, surfaceStep, surfaceStepLinear, encodeRow, decodeRow } from "../../../studio/visualizations/audioDunes/reference.js";
import { createRng } from "../../../studio/core/rng.js";

/** Frames from a camera flown to random places, with random swells. */
function frames(count, seed, view) {
  const rng = createRng(seed);
  const cam = createCamera(C, seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    cam.z += rng() * 500;
    cam.x += (rng() - 0.5) * 200;
    cam.t += rng() * 100;
    for (let s = 0; s < 30; s++) cam.advance({ ...CALM_DRIVE, speed: 4, swell: 1 + 0.25 * rng() });
    const swell = 1 + 0.25 * rng();
    out.push(cam.frameValues(view, { ...CALM_DRIVE, swell }));
  }
  return out;
}

describe("columnRows", () => {
  test("follows S(c,k) = horizon − (height − cameraY)·f / z_k with the camera-relative x of the column centre", () => {
    const view = createView(320, 240);
    const [frame] = frames(1, 4, view);
    const c = 17;
    const rows = columnRows(C, frame, c);
    expect(rows).toBeInstanceOf(Float64Array);
    expect(rows).toHaveLength(C.STEPS);
    for (const k of [0, 50, 120, 219]) {
      const z = C.stepDepth(k);
      const xc = (((c + 0.5) * C.CELL - view.cx) * z) / view.focal;
      let h = 0;
      for (let i = 0; i < 4; i++) h += C.W_AMP[i] * frame.uAudio[2] * Math.sin(frame.uPhase[i] + C.W_KX[i] * xc + C.W_KZ[i] * z);
      expect(rows[k]).toBeCloseTo(view.horizon - ((h - frame.uCam[1]) * view.focal) / z, 9);
    }
    // far steps crowd toward the horizon row
    expect(Math.abs(rows[219] - view.horizon)).toBeLessThan(Math.abs(rows[0] - view.horizon));
  });
});

describe("horizon", () => {
  test("never increases with depth, and holds ROW_MAX before the first useful step", () => {
    const view = createView(1440, 900);
    for (const frame of frames(8, 9, view)) {
      const first = frame.uAnim[2];
      for (const c of [0, 60, 180, 359]) {
        const occ = horizon(columnRows(C, frame, c), first);
        for (let k = 1; k < occ.length; k++) expect(occ[k]).toBeLessThanOrEqual(occ[k - 1]);
        for (let k = 0; k < Math.min(first, C.STEPS); k++) expect(occ[k]).toBe(C.ROW_MAX);
      }
    }
  });

  test("hides the steps behind a crest: they lie below the running minimum", () => {
    const rows = Float64Array.from([500, 450, 400, 420, 440, 390, 380]);
    expect([...horizon(rows)]).toEqual([500, 450, 400, 400, 400, 390, 380]);
  });
});

describe("surfaceStep", () => {
  test("equals surfaceStepLinear for every row of random columns", () => {
    let compared = 0;
    let sky = 0;
    for (const [w, h] of [[320, 240], [1440, 900]]) {
      const view = createView(w, h);
      for (const frame of frames(6, w, view)) {
        const first = frame.uAnim[2];
        for (const c of [0, 13, Math.floor(view.surfW / 2), view.surfW - 1]) {
          const occ = horizon(columnRows(C, frame, c), first);
          for (let y = -2; y <= h + 2; y += 0.5) {
            const linear = surfaceStepLinear(occ, y);
            expect(surfaceStep(occ, y)).toBe(linear);
            expect(surfaceStep(occ, y, Math.min(first, C.STEPS))).toBe(linear); // starting at the first useful step
            if (linear < 0) sky++;
            compared++;
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(10000);
    expect(sky).toBeGreaterThan(0); // the rows above the horizon are sky
  });

  test("on random non-increasing columns too, including ties and plateaus", () => {
    const rng = createRng(77);
    for (let n = 0; n < 200; n++) {
      const occ = new Float64Array(C.STEPS);
      let v = 2000 * rng();
      for (let k = 0; k < C.STEPS; k++) {
        if (rng() < 0.7) v -= Math.floor(rng() * 20);
        occ[k] = v;
      }
      for (let y = occ[C.STEPS - 1] - 3; y <= occ[0] + 3; y += 1) expect(surfaceStep(occ, y)).toBe(surfaceStepLinear(occ, y));
    }
  });

  test("nine probes are enough for 220 steps", () => {
    expect(2 ** C.SEARCH_PROBES).toBeGreaterThanOrEqual(C.STEPS);
  });
});

describe("row encoding", () => {
  test("encodeRow and decodeRow round-trip within 0.0625 px over −1024 … 7167.875", () => {
    for (let px = -1024; px <= C.ROW_MAX; px += 0.37) {
      const [r, g] = encodeRow(px);
      expect(Number.isInteger(r) && r >= 0 && r <= 255).toBe(true);
      expect(Number.isInteger(g) && g >= 0 && g <= 255).toBe(true);
      expect(Math.abs(decodeRow(r, g) - px)).toBeLessThanOrEqual(0.0625);
    }
    expect(decodeRow(...encodeRow(C.ROW_MAX))).toBe(C.ROW_MAX);
    expect(decodeRow(...encodeRow(-1024))).toBe(-1024);
  });

  test("rows outside the range clamp to its ends, and 0.125 px is the step", () => {
    expect(decodeRow(...encodeRow(1e6))).toBe(C.ROW_MAX);
    expect(decodeRow(...encodeRow(-5000))).toBe(-1024);
    expect(decodeRow(...encodeRow(100.125)) - decodeRow(...encodeRow(100))).toBe(0.125);
  });
});
