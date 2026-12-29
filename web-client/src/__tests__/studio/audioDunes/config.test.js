// The dunes' single source of truth (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §4; task T128):
// every constant the shaders use comes from config.js through glslConstants(), with config.js's values.
import { describe, expect, test } from "vitest";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { DARK_DUNE_OPTIONS, paletteLut } from "../../../studio/core/palettes.js";
import common from "../../../studio/visualizations/audioDunes/shaders/common.glsl?raw";
import fullscreen from "../../../studio/visualizations/audioDunes/shaders/fullscreen.vert.glsl?raw";
import columns from "../../../studio/visualizations/audioDunes/shaders/columns.frag.glsl?raw";
import occlusion from "../../../studio/visualizations/audioDunes/shaders/occlusion.frag.glsl?raw";
import surface from "../../../studio/visualizations/audioDunes/shaders/surface.frag.glsl?raw";
import update from "../../../studio/visualizations/audioDunes/shaders/particles.update.vert.glsl?raw";
import draw from "../../../studio/visualizations/audioDunes/shaders/particles.draw.vert.glsl?raw";
import motes from "../../../studio/visualizations/audioDunes/shaders/motes.vert.glsl?raw";
import sprite from "../../../studio/visualizations/audioDunes/shaders/sprite.frag.glsl?raw";
import composite from "../../../studio/visualizations/audioDunes/shaders/composite.frag.glsl?raw";
import present from "../../../studio/visualizations/audioDunes/shaders/present.frag.glsl?raw";
import spectrum from "../../../studio/visualizations/audioDunes/shaders/spectrum.frag.glsl?raw";

const SHADERS = { common, fullscreen, columns, occlusion, surface, update, draw, motes, sprite, composite, present, spectrum };

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/** name → { type, text } for every `const <type> NAME = <value>;` glslConstants() declares. */
function declared() {
  const out = new Map();
  for (const m of C.glslConstants().matchAll(/^const (int|float|vec[234]) ([A-Z][A-Z0-9_]*) = (.+);$/gm)) out.set(m[2], { type: m[1], text: m[3] });
  return out;
}

const luma = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;

describe("the dark palettes (specs/007 FR-014)", () => {
  test("sky, haze and sand stay at or under a luma of 70 with the sheen; the dust stays visible", () => {
    expect(DARK_DUNE_OPTIONS.length).toBeGreaterThan(1);
    for (const { value } of DARK_DUNE_OPTIONS) {
      const lut = paletteLut(value);
      const at = (i) => luma([lut[i * 3], lut[i * 3 + 1], lut[i * 3 + 2]]);
      for (const p of [C.PAL_SKY_TOP, C.PAL_SKY_HORIZON, C.PAL_HAZE, C.PAL_SHADOW]) expect(p).toBeLessThanOrEqual(C.PAL_LIT);
      for (let i = 0; i <= Math.ceil(255 * C.PAL_LIT); i++) expect(at(i) * (1 + C.SHEEN_GAIN), `${value} at ${i}`).toBeLessThanOrEqual(70);
      expect(at(Math.round(255 * C.PAL_DUST)), `${value} dust`).toBeGreaterThanOrEqual(90);
    }
  });
});

describe("glslConstants()", () => {
  test("declares every ALL_CAPS identifier the 12 shaders use and do not #define themselves", () => {
    const names = declared();
    expect(Object.keys(SHADERS)).toHaveLength(12);
    for (const [file, raw] of Object.entries(SHADERS)) {
      const src = stripComments(raw);
      const defined = new Set([...src.matchAll(/#define\s+([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]));
      const used = new Set([...src.matchAll(/\b[A-Z][A-Z0-9_]*[A-Z0-9]\b/g)].map((m) => m[0]));
      for (const name of used) {
        if (defined.has(name)) continue;
        expect(names.has(name), `${file} uses ${name}`).toBe(true);
      }
    }
  });

  test("with the values of config.js: ints for counts, floats with a decimal point, vectors as vecN", () => {
    const names = declared();
    expect(names.size).toBeGreaterThan(20);
    for (const [name, { type, text }] of names) {
      const value = C[name];
      expect(value, `config.js exports ${name}`).toBeDefined();
      if (type === "int") {
        expect(Number.isInteger(value)).toBe(true);
        expect(text).toBe(String(value));
      } else if (type === "float") {
        expect(text, `${name} has a decimal point`).toMatch(/\./);
        expect(Number(text)).toBe(value);
      } else {
        const parts = text.match(/^vec(\d)\((.*)\)$/);
        expect(parts, `${name} is a vector`).not.toBeNull();
        expect(Number(parts[1])).toBe(value.length);
        const nums = parts[2].split(",").map((x) => x.trim());
        for (const x of nums) expect(x).toMatch(/\./);
        expect(nums.map(Number)).toEqual([...value]);
      }
    }
    expect(names.get("STEPS")).toEqual({ type: "int", text: "220" });
    expect(names.get("W_AMP")).toEqual({ type: "vec4", text: "vec4(1.15, 0.8, 0.3, 0.14)" });
  });

  test("the wave constants are wavenumber × direction (0° along the flight, +z), from W_DIR and W_LEN in double precision", () => {
    for (let i = 0; i < 4; i++) {
      const k = (2 * Math.PI) / C.W_LEN[i];
      const a = (C.W_DIR[i] * Math.PI) / 180;
      expect(C.W_KZ[i]).toBeCloseTo(k * Math.cos(a), 14);
      expect(C.W_KX[i]).toBeCloseTo(k * Math.sin(a), 14);
      expect(Math.hypot(C.W_KX[i], C.W_KZ[i])).toBeCloseTo(k, 14);
    }
    expect(Math.hypot(...C.LIGHT)).toBeCloseTo(1, 14);
  });
});

describe("particleCounts", () => {
  test("stays within 26,000–110,000 particles and 110–320 motes", () => {
    for (const [w, h] of [[1, 1], [320, 240], [390, 844], [800, 600], [1440, 900], [1920, 1080], [2560, 1440], [7680, 4320]]) {
      const { particles, motes } = C.particleCounts(w, h);
      expect(particles).toBeGreaterThanOrEqual(26000);
      expect(particles).toBeLessThanOrEqual(110000);
      expect(motes).toBeGreaterThanOrEqual(110);
      expect(motes).toBeLessThanOrEqual(320);
      expect(Number.isInteger(particles) && Number.isInteger(motes)).toBe(true);
    }
    expect(C.particleCounts(390, 844)).toEqual({ particles: 26000, motes: 110 });
    expect(C.particleCounts(1920, 1080)).toEqual({ particles: 110000, motes: 320 });
  });

  test("does not decrease as the area grows", () => {
    let last = C.particleCounts(0, 0);
    for (let s = 50; s <= 3000; s += 50) {
      const now = C.particleCounts(s, Math.round(s * 0.6));
      expect(now.particles).toBeGreaterThanOrEqual(last.particles);
      expect(now.motes).toBeGreaterThanOrEqual(last.motes);
      last = now;
    }
  });
});

describe("dustShare", () => {
  test("draws every particle from 1440 × 900 up, and keeps the reference density on smaller canvases", () => {
    expect(C.dustShare(1440, 900)).toBe(1);
    expect(C.dustShare(1920, 1080)).toBe(1);
    expect(C.dustShare(3840, 2160)).toBe(1);
    for (const [w, h, dpr] of [[320, 240, 1], [390, 844, 1], [800, 600, 1], [2880, 1800, 2], [780, 1688, 2]]) {
      const share = C.dustShare(w, h, dpr);
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThan(1);
      const perCssPixel = (C.particleCounts(w, h).particles * share) / ((w * h) / (dpr * dpr));
      expect(perCssPixel).toBeCloseTo(C.DUST_DENSITY_REF, 6);
    }
    expect(C.dustShare(0, 0)).toBeGreaterThan(0);
  });
});

describe("depth steps", () => {
  test("the inverse-depth step formula gives Z_NEAR at k = 0 and Z_FAR at k = STEPS − 1 = 219", () => {
    expect(C.STEPS).toBe(220);
    expect(C.stepDepth(0)).toBeCloseTo(C.Z_NEAR, 12);
    expect(C.stepDepth(219)).toBeCloseTo(C.Z_FAR, 9);
  });

  test("steps are evenly spaced in inverse depth, and depthStep inverts stepDepth", () => {
    const d = 1 / C.stepDepth(1) - 1 / C.stepDepth(0);
    for (let k = 1; k < C.STEPS; k++) expect(1 / C.stepDepth(k) - 1 / C.stepDepth(k - 1)).toBeCloseTo(d, 12);
    for (const k of [0, 1, 50.5, 120, 219]) expect(C.depthStep(C.stepDepth(k))).toBeCloseTo(k, 9);
  });
});
