// The floating motes (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §11; task T129).
import { describe, expect, test } from "vitest";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { createCamera, createView, CALM_DRIVE } from "../../../studio/visualizations/audioDunes/camera.js";
import { createMotes, MOTE_FLOATS } from "../../../studio/visualizations/audioDunes/motes.js";
import { createRng } from "../../../studio/core/rng.js";

const fly = { ...CALM_DRIVE, speed: C.MAX_SPEED, swell: 1.2 };

function run(seed, rngSeed, steps, size = [1440, 900]) {
  const view = createView(size[0], size[1]);
  const counts = C.particleCounts(size[0], size[1]);
  const cam = createCamera(C, seed);
  const motes = createMotes(counts, seed, view);
  const rng = createRng(rngSeed);
  const frames = [];
  for (let s = 0; s < steps; s++) {
    cam.advance(fly);
    motes.step(cam, rng);
    if (s % 50 === 49) frames.push(Float32Array.from(motes.project(cam, view)));
  }
  return { frames, motes, cam, view };
}

describe("motes", () => {
  test("the same seed gives the same sequence", () => {
    const a = run(3, 99, 400);
    const b = run(3, 99, 400);
    expect(a.frames).toHaveLength(8);
    for (let i = 0; i < a.frames.length; i++) expect(a.frames[i]).toEqual(b.frames[i]);
    const c = run(4, 99, 400);
    expect(c.frames[0]).not.toEqual(a.frames[0]);
  });

  test("respawns take their randomness from the generator passed to step()", () => {
    // The first placement comes from the seed alone…
    const view = createView(1440, 900);
    const cam = createCamera(C, 3);
    const placed = Float32Array.from(createMotes(C.particleCounts(1440, 900), 3, view).project(cam, view));
    expect(Float32Array.from(createMotes(C.particleCounts(1440, 900), 3, view).project(cam, view))).toEqual(placed);
    // …while the respawns, once the camera has flown past some motes, follow the generator passed to step().
    const a = run(3, 99, 600);
    const b = run(3, 100, 600);
    expect(b.frames[7]).not.toEqual(a.frames[7]);
  });

  test("the count follows particleCounts", () => {
    for (const [w, h] of [[320, 240], [390, 844], [1440, 900], [1920, 1080], [3840, 2160]]) {
      const counts = C.particleCounts(w, h);
      const motes = createMotes(counts, 1, createView(w, h));
      expect(motes.count).toBe(counts.motes);
      const out = motes.project(createCamera(C, 1), createView(w, h));
      expect(out).toHaveLength(counts.motes * MOTE_FLOATS);
      expect(MOTE_FLOATS * 4).toBe(24); // 24 bytes per mote
    }
    expect(createMotes(200, 1).count).toBe(200);
  });

  test("kinds follow distance: glow (2) farther than MOTE_NEAR, bokeh (3) nearer; depth steps match the depth", () => {
    const { motes, cam, view } = run(6, 7, 300);
    const out = motes.project(cam, view);
    let near = 0;
    let far = 0;
    for (let i = 0; i < motes.count; i++) {
      const { z } = motes.mote(i);
      const kind = out[i * MOTE_FLOATS + 4];
      expect(kind).toBe(z > C.MOTE_NEAR ? 2 : 3);
      if (kind === 3) near++;
      else far++;
      const k = out[i * MOTE_FLOATS + 5];
      expect(k).toBe(Math.min(C.STEPS - 1, Math.max(0, Math.floor(C.depthStep(z)))));
      expect(out[i * MOTE_FLOATS + 2]).toBeGreaterThan(0); // radius
      expect(out[i * MOTE_FLOATS + 3]).toBeGreaterThanOrEqual(0); // alpha
      expect(out[i * MOTE_FLOATS + 3]).toBeLessThanOrEqual(C.MOTE_ALPHA);
    }
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(0);
  });

  test("motes stay in the depth range and float above the sand", () => {
    const { motes, cam } = run(8, 8, 900);
    for (let i = 0; i < motes.count; i++) {
      const m = motes.mote(i);
      expect(m.z).toBeGreaterThanOrEqual(C.MOTE_Z_MIN);
      expect(m.z).toBeLessThanOrEqual(C.MOTE_Z_MAX);
      expect(m.height).toBeGreaterThanOrEqual(C.MOTE_HEIGHT_MIN);
      expect(Number.isFinite(cam.heightAt(m.x, m.z))).toBe(true);
    }
  });

  test("restore(snapshot()) gives another set of the same size the same motes", () => {
    const view = createView(800, 600);
    const counts = C.particleCounts(800, 600);
    const cam = createCamera(C, 5);
    const a = createMotes(counts, 5, view);
    const b = createMotes(counts, 6, view);
    const rng = createRng(1);
    for (let s = 0; s < 300; s++) {
      cam.advance(fly);
      a.step(cam, rng);
    }
    b.restore(a.snapshot());
    expect(Float32Array.from(b.project(cam, view))).toEqual(Float32Array.from(a.project(cam, view)));
    const ra = createRng(2);
    const rb = createRng(2);
    for (let s = 0; s < 100; s++) {
      cam.advance(fly);
      a.step(cam, ra);
      b.step(cam, rb);
    }
    expect(Float32Array.from(b.project(cam, view))).toEqual(Float32Array.from(a.project(cam, view)));
    // A snapshot is a copy.
    const snap = a.snapshot();
    a.step(cam, ra);
    expect(snap[1]).not.toBe(a.mote(0).z);
  });

  test("reset() returns to the seed's first placement, whatever generator stepped them", () => {
    const view = createView(800, 600);
    const cam = createCamera(C, 5);
    const motes = createMotes(C.particleCounts(800, 600), 5, view);
    const first = Float32Array.from(motes.project(cam, view));
    const rng = createRng(1);
    for (let s = 0; s < 500; s++) {
      cam.advance(fly);
      motes.step(cam, rng);
    }
    cam.reset();
    motes.reset();
    expect(Float32Array.from(motes.project(cam, view))).toEqual(first);
  });
});
