// The dunes' camera (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §5, §10; task T127).
import { describe, expect, test } from "vitest";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { createCamera, createView, decodeFrame, FRAME_BYTES, CALM_DRIVE } from "../../../studio/visualizations/audioDunes/camera.js";

const TAU = 2 * Math.PI;
const drive = (over = {}) => ({ ...CALM_DRIVE, ...over });

describe("phases", () => {
  test("after 30 hours of flight, every phase is in [0, 2π) and sin() agrees with the unreduced argument within 1e-9", () => {
    const cam = createCamera(C, 7);
    const hours = 30;
    cam.z += C.LANDSCAPE_SPEED * hours * 3600;
    cam.x += 123.456;
    const phases = cam.phases;
    expect(phases).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      const raw = C.W_KX[i] * cam.x + C.W_KZ[i] * cam.z;
      expect(Math.abs(raw)).toBeGreaterThan(1e4); // really far from the origin
      expect(phases[i]).toBeGreaterThanOrEqual(0);
      expect(phases[i]).toBeLessThan(TAU);
      expect(Math.abs(Math.sin(phases[i]) - Math.sin(raw))).toBeLessThan(1e-9);
      expect(Math.abs(Math.cos(phases[i]) - Math.cos(raw))).toBeLessThan(1e-9);
    }
  });

  test("negative arguments are reduced into [0, 2π) too", () => {
    const cam = createCamera(C, 1);
    cam.x = -5e4;
    cam.z = -7e4;
    for (const p of cam.phases) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(TAU);
    }
  });
});

describe("the flight", () => {
  test("the landscape moves at one speed: every step is LANDSCAPE_SPEED·dt along +z, with dX = 0", () => {
    const cam = createCamera(C, 3);
    const x0 = cam.x;
    for (let i = 1; i <= 600; i++) {
      const before = cam.z;
      cam.advance();
      expect(cam.dX).toBe(0);
      expect(cam.dZ).toBe(C.LANDSCAPE_SPEED * C.DT);
      expect(cam.z - before).toBeCloseTo(cam.dZ, 9);
      expect(cam.x).toBe(x0);
      expect(cam.step).toBe(i);
    }
  });

  test("the camera never bobs: one height, above the highest possible sand", () => {
    const cam = createCamera(C, 5);
    for (let i = 0; i < 10000; i++) {
      cam.advance();
      if (cam.height !== C.CAMERA_HEIGHT) throw new Error(`height ${cam.height} at step ${i}`);
    }
    expect(C.CAMERA_HEIGHT - C.W_AMP.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.5);
  });

  test("the dunes keep their shape: the sand at a fixed place in the world stays at the same height", () => {
    const cam = createCamera(C, 5);
    const z0 = cam.z;
    const at = (d) => cam.heightAt(1.5, z0 + d - cam.z);
    const before = [0, 10, 40].map(at);
    for (let i = 0; i < 3000; i++) cam.advance();
    [0, 10, 40].map(at).forEach((h, i) => expect(h).toBeCloseTo(before[i], 9));
  });

  test("the start is determined by the seed, and reset() returns to it", () => {
    const a = createCamera(C, 11);
    const b = createCamera(C, 11);
    const c = createCamera(C, 12);
    expect([a.x, a.z]).toEqual([b.x, b.z]);
    expect([a.x, a.z]).not.toEqual([c.x, c.z]);
    const start = [a.x, a.z, a.height];
    for (let i = 0; i < 100; i++) a.advance();
    expect(a.z).toBeGreaterThan(start[1]);
    a.reset();
    expect([a.x, a.z, a.height]).toEqual(start);
    expect(a.step).toBe(0);
  });

  test("restore(snapshot()) gives another camera the same state: both then fly and pack the same Frame", () => {
    const a = createCamera(C, 11);
    const b = createCamera(C, 12);
    for (let i = 0; i < 200; i++) a.advance();
    for (let i = 0; i < 50; i++) b.advance();
    b.restore(a.snapshot());
    const view = createView(800, 600);
    for (let i = 0; i < 30; i++) {
      a.advance();
      b.advance();
    }
    expect([b.x, b.z, b.height, b.step, b.dX, b.dZ]).toEqual([a.x, a.z, a.height, a.step, a.dX, a.dZ]);
    const fa = new ArrayBuffer(FRAME_BYTES);
    const fb = new ArrayBuffer(FRAME_BYTES);
    a.packFrame(view, drive(), 1, fa);
    b.packFrame(view, drive(), 1, fb);
    expect(new Uint8Array(fb)).toEqual(new Uint8Array(fa));
    // A snapshot is a copy: changing the camera afterwards does not change it.
    const s = a.snapshot();
    a.advance();
    expect(s.z).not.toBe(a.z);
  });
});

describe("the Frame block", () => {
  test("packFrame writes the 128-byte std140 layout of §5 through Float32Array and Uint32Array views", () => {
    const cam = createCamera(C, 9);
    for (let i = 0; i < 5; i++) cam.advance();
    const view = createView(320, 240, 1.5);
    const d = drive({ lift: 0.4, burst: 0.7, sparkle: 0.2 });
    const buf = cam.packFrame(view, d, 1234);
    expect(buf).toBeInstanceOf(ArrayBuffer);
    expect(buf.byteLength).toBe(FRAME_BYTES);
    expect(FRAME_BYTES).toBe(128);
    const dv = new DataView(buf);
    const f32 = (byte) => [0, 1, 2, 3].map((i) => dv.getFloat32(byte + 4 * i, true));
    const u32 = (byte) => [0, 1, 2, 3].map((i) => dv.getUint32(byte + 4 * i, true));
    const near = (got, want) => want.forEach((w, i) => expect(got[i]).toBeCloseTo(w, 4));
    near(f32(0), cam.phases); // uPhase
    near(f32(16), [320, 240, view.focal, view.horizon]); // uView
    near(f32(32), [160, cam.height, Math.tan((C.FOV_Y * Math.PI) / 360), 1.5]); // uCam
    near(f32(48), [0.4, 0, cam.firstUsefulStep(view), C.DT]); // uAnim
    near(f32(64), [0, cam.dZ, Math.ceil(320 / C.CELL), Math.ceil(240 / C.CELL)]); // uDelta
    near(f32(80), [320, 240, 0, 0]); // uCanvas
    expect(u32(96)).toEqual([5, 1234, 0, 0]); // uInts
    near(f32(112), [0.7, 0.2, 0, 0]); // uAudio
    expect(decodeFrame(buf).uInts).toEqual([5, 1234, 0, 0]);
  });

  test("the view: focal length from the field of view, horizon row, SURF size in cells", () => {
    const v = createView(1440, 900);
    expect(v.focal).toBeCloseTo(450 / Math.tan((C.FOV_Y * Math.PI) / 360), 9);
    expect(v.horizon).toBeCloseTo(C.HORIZON_FRAC * 900, 9);
    expect([v.surfW, v.surfH]).toEqual([360, 225]);
    expect(createView(321, 241).surfW).toBe(81);
  });
});

describe("firstUsefulStep", () => {
  /** Brute force: the first k where the highest possible sand projects above the bottom edge. */
  function brute(view, camY) {
    const hmax = C.W_AMP.reduce((a, b) => a + b, 0);
    for (let k = 0; k < C.STEPS; k++) {
      const row = view.horizon - ((hmax - camY) * view.focal) / C.stepDepth(k);
      if (row < view.height) return k;
    }
    return C.STEPS;
  }

  test("agrees with a brute-force check over sizes and camera heights", () => {
    for (const [w, h] of [[320, 240], [390, 844], [1440, 900], [2560, 1440]]) {
      const view = createView(w, h);
      for (const height of [2.5, 3, C.CAMERA_HEIGHT, 5, 8]) {
        const cam = createCamera({ ...C, CAMERA_HEIGHT: height }, 2);
        expect(cam.firstUsefulStep(view)).toBe(brute(view, height));
      }
    }
  });

  test("is 0 when the highest sand could reach the camera's height, and 220 when nothing can show", () => {
    const cam = createCamera(C, 2);
    const view = createView(320, 240);
    expect(createCamera({ ...C, CAMERA_HEIGHT: 1 }, 2).firstUsefulStep(view)).toBe(0);
    const flat = { ...view, height: view.horizon }; // no rows below the horizon
    expect(cam.firstUsefulStep(flat)).toBe(C.STEPS);
  });
});
