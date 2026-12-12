// The dunes' camera (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §5, §10; task T127).
import { describe, expect, test } from "vitest";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { createCamera, createView, decodeFrame, FRAME_BYTES, CALM_DRIVE } from "../../../studio/visualizations/audioDunes/camera.js";

const TAU = 2 * Math.PI;
const drive = (over = {}) => ({ ...CALM_DRIVE, ...over });

describe("phases", () => {
  test("after 10 hours of flight at full speed, every phase is in [0, 2π) and sin() agrees with the unreduced argument within 1e-9", () => {
    const cam = createCamera(C, 7);
    const hours = 10;
    cam.z += C.MAX_SPEED * hours * 3600;
    cam.x += 123.456;
    cam.t = hours * 3600;
    const phases = cam.phases;
    expect(phases).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      const raw = C.W_KX[i] * cam.x + C.W_KZ[i] * cam.z + C.W_SPEED[i] * cam.t;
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
    cam.t = 0;
    for (const p of cam.phases) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(TAU);
    }
  });
});

describe("the flight", () => {
  test("speed approaches its target with the time constant SPEED_EASE_S", () => {
    const cam = createCamera(C, 3);
    expect(cam.speed).toBe(C.CALM_SPEED);
    const steps = Math.round(C.SPEED_EASE_S / C.DT); // one time constant
    for (let i = 0; i < steps; i++) cam.advance(drive({ speed: C.MAX_SPEED }));
    const gap = C.MAX_SPEED - C.CALM_SPEED;
    expect(C.MAX_SPEED - cam.speed).toBeCloseTo(gap * Math.exp(-(steps * C.DT) / C.SPEED_EASE_S), 9);
    for (let i = 0; i < 5 * steps; i++) cam.advance(drive({ speed: C.MAX_SPEED }));
    expect(C.MAX_SPEED - cam.speed).toBeLessThan(gap * 0.01);
    // and back down, with the same time constant
    const top = cam.speed;
    for (let i = 0; i < steps; i++) cam.advance(drive({ speed: C.CALM_SPEED }));
    expect(cam.speed - C.CALM_SPEED).toBeCloseTo((top - C.CALM_SPEED) * Math.exp(-1), 6);
  });

  test("each step moves the camera along +z by speed·dt, records dX = 0 and dZ, and advances the wave time", () => {
    const cam = createCamera(C, 3);
    const z0 = cam.z;
    const x0 = cam.x;
    cam.advance(drive({ speed: 2 }));
    expect(cam.dX).toBe(0);
    expect(cam.dZ).toBeCloseTo(cam.speed * C.DT, 12);
    expect(cam.z - z0).toBeCloseTo(cam.dZ, 12);
    expect(cam.x).toBe(x0);
    expect(cam.t).toBeCloseTo(C.DT, 12);
    expect(cam.step).toBe(1);
  });

  test("the start is determined by the seed, and reset() returns to it", () => {
    const a = createCamera(C, 11);
    const b = createCamera(C, 11);
    const c = createCamera(C, 12);
    expect([a.x, a.z]).toEqual([b.x, b.z]);
    expect([a.x, a.z]).not.toEqual([c.x, c.z]);
    const start = [a.x, a.z, a.t, a.speed, a.height];
    for (let i = 0; i < 100; i++) a.advance(drive({ speed: 3, swell: 1.2 }));
    expect(a.z).toBeGreaterThan(start[1]);
    a.reset();
    expect([a.x, a.z, a.t, a.speed, a.height]).toEqual(start);
    expect(a.step).toBe(0);
  });

  test("restore(snapshot()) gives another camera the same state: both then fly and pack the same Frame", () => {
    const a = createCamera(C, 11);
    const b = createCamera(C, 12);
    for (let i = 0; i < 200; i++) a.advance(drive({ speed: 3, swell: 1.2 }));
    for (let i = 0; i < 50; i++) b.advance(drive());
    b.restore(a.snapshot());
    const view = createView(800, 600);
    for (let i = 0; i < 30; i++) {
      a.advance(drive({ speed: 2 }));
      b.advance(drive({ speed: 2 }));
    }
    expect([b.x, b.z, b.t, b.speed, b.height, b.step, b.dX, b.dZ]).toEqual([a.x, a.z, a.t, a.speed, a.height, a.step, a.dX, a.dZ]);
    const fa = new ArrayBuffer(FRAME_BYTES);
    const fb = new ArrayBuffer(FRAME_BYTES);
    a.packFrame(view, drive(), 1, fa);
    b.packFrame(view, drive(), 1, fb);
    expect(new Uint8Array(fb)).toEqual(new Uint8Array(fa));
    // A snapshot is a copy: changing the camera afterwards does not change it.
    const s = a.snapshot();
    a.advance(drive());
    expect(s.z).not.toBe(a.z);
  });

  test("the camera stays above the sand under it while flying fast over swollen dunes", () => {
    const cam = createCamera(C, 5);
    for (let i = 0; i < 60 * 60; i++) {
      cam.advance(drive({ speed: C.MAX_SPEED, swell: 1.25 }));
      expect(cam.height - cam.heightAt(0, 0)).toBeGreaterThan(0.5);
    }
  });
});

describe("the Frame block", () => {
  test("packFrame writes the 128-byte std140 layout of §5 through Float32Array and Uint32Array views", () => {
    const cam = createCamera(C, 9);
    for (let i = 0; i < 5; i++) cam.advance(drive({ speed: 2 }));
    const view = createView(320, 240, 1.5);
    const d = drive({ lift: 0.4, burst: 0.7, sparkle: 0.2, swell: 1.1, tint: 0.65 });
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
    near(f32(48), [0.4, 0, cam.firstUsefulStep(view, 1.1), C.DT]); // uAnim
    near(f32(64), [0, cam.dZ, Math.ceil(320 / C.CELL), Math.ceil(240 / C.CELL)]); // uDelta
    near(f32(80), [320, 240, 0, 0]); // uCanvas
    expect(u32(96)).toEqual([5, 1234, 0, 0]); // uInts
    near(f32(112), [0.7, 0.2, 1.1, 0.65]); // uAudio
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
  function brute(view, camY, swell) {
    const hmax = C.W_AMP.reduce((a, b) => a + b, 0) * swell;
    for (let k = 0; k < C.STEPS; k++) {
      const row = view.horizon - ((hmax - camY) * view.focal) / C.stepDepth(k);
      if (row < view.height) return k;
    }
    return C.STEPS;
  }

  test("agrees with a brute-force check over sizes, swells and camera positions", () => {
    const cam = createCamera(C, 2);
    let checked = 0;
    for (const [w, h] of [[320, 240], [390, 844], [1440, 900], [2560, 1440]]) {
      const view = createView(w, h);
      for (let i = 0; i < 40; i++) {
        cam.advance(drive({ speed: C.MAX_SPEED, swell: 1 + (i % 6) * 0.05 }));
        for (const swell of [1, 1.12, 1.25]) {
          expect(cam.firstUsefulStep(view, swell)).toBe(brute(view, cam.height, swell));
          checked++;
        }
      }
    }
    expect(checked).toBe(480);
  });

  test("is 0 when the highest sand could reach the camera's height, and 220 when nothing can show", () => {
    const cam = createCamera(C, 2);
    const view = createView(320, 240);
    expect(cam.firstUsefulStep(view, 100)).toBe(0);
    const flat = { ...view, height: view.horizon }; // no rows below the horizon
    expect(cam.firstUsefulStep(flat, 1)).toBe(C.STEPS);
  });
});
