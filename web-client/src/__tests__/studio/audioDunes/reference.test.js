// The CPU reference for passes 1–3 (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §12; task T130).
import { describe, expect, test } from "vitest";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { createCamera, createView } from "../../../studio/visualizations/audioDunes/camera.js";
import { columnRows, horizon, surfaceStep, surfaceStepLinear, encodeRow, decodeRow, grainHop } from "../../../studio/visualizations/audioDunes/reference.js";
import { createRng } from "../../../studio/core/rng.js";

/** Frames from a camera flown to random places. */
function frames(count, seed, view) {
  const rng = createRng(seed);
  const cam = createCamera(C, seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    cam.z += rng() * 500;
    cam.x += (rng() - 0.5) * 200;
    for (let s = 0; s < 30; s++) cam.advance();
    out.push(cam.frameValues(view));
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
      for (let i = 0; i < 4; i++) h += C.W_AMP[i] * Math.sin(frame.uPhase[i] + C.W_KX[i] * xc + C.W_KZ[i] * z);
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

describe("grainHop: each range of sound moves its own sand (specs/007 FR-016 to FR-018)", () => {
  const rng = createRng(7);
  const grains = Array.from({ length: 20000 }, (_, i) => ({ z: 1.5 + rng() * 60, seed: Math.fround(rng()), age: rng() * 5, bass: i % C.BASS_EVERY === 0 }));
  const hop = (g, levels, age = g.age) => grainHop(g.z, g.seed, age, g.bass, levels);

  test("silence moves nothing; each range moves only its own grains", () => {
    for (const g of grains) {
      expect(hop(g, [0, 0, 0])).toBe(0);
      if (!g.bass) expect(hop(g, [1, 0, 0])).toBe(0);
      if (g.bass) expect(hop(g, [0, 1, 1])).toBe(0);
      if (g.z < C.NEAR_END - 1 || g.z > C.MID_END + 1) expect(hop(g, [0, 1, 0])).toBe(0);
      if (g.z < C.MID_END - 1) expect(hop(g, [0, 0, 1])).toBe(0);
    }
    expect(C.PARTICLES_MAX / C.BASS_EVERY).toBe(1000);
  });

  test("the grains of a group are out of step: at any moment about half rise while the others fall, to different heights", () => {
    for (const levels of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const moving = grains.filter((g) => hop(g, levels) > 0);
      expect(moving.length).toBeGreaterThan(100);
      const rising = moving.filter((g) => hop(g, levels, g.age + 1e-4) > hop(g, levels)).length / moving.length;
      expect(rising).toBeGreaterThan(0.35);
      expect(rising).toBeLessThan(0.65);
      const heights = moving.map((g) => hop(g, levels)).sort((a, b) => a - b);
      expect(heights.at(-1)).toBeGreaterThan(3 * heights[Math.floor(heights.length / 4)]);
    }
  });

  test("a grain passing from one distance to the next never jumps", () => {
    for (const g of grains.slice(1, 60)) {
      let last = null;
      for (let z = 3; z < 20; z += 0.01) {
        const h = hop({ ...g, z, bass: false }, [1, 1, 1]);
        if (last !== null) expect(Math.abs(h - last)).toBeLessThan(0.02);
        last = h;
      }
    }
  });
});
