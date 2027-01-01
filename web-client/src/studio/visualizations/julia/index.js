import { createEscapeInstance, validateView } from "../mandelbrot/escapeView.js";
import { paletteKnob } from "../../core/palettes.js";

const DEFAULT_VIEW = { cx: 0, cy: 0, zoom: 1 };

/** `options` for createEscapeInstance: the version that sound moves (sound.js) is `live`. */
export const createJulia = (canvas, config, ctx, options) => createEscapeInstance(canvas, config, ctx, { getC: (v) => [v.cRe, v.cIm], span: 3.2, ...options });

export default {
  id: "julia",
  name: "Julia set",
  animated: false,
  random: false,
  interactive: true,
  defaultView: DEFAULT_VIEW,
  validateView: (v) => validateView(v, DEFAULT_VIEW),
  knobs: [
    { key: "cRe", label: "c, real part", type: "range", min: -2, max: 2, step: 0.0001, default: -0.8 },
    { key: "cIm", label: "c, imaginary part", type: "range", min: -2, max: 2, step: 0.0001, default: 0.156 },
    { key: "iterations", label: "Iteration limit", type: "range", min: 50, max: 5000, step: 1, default: 300, scale: "log", live: false },
    paletteKnob("palette", "magma"),
    { key: "smooth", label: "Smooth coloring", type: "toggle", default: true },
  ],
  presets: [
    { id: "default", name: "Spiral (−0.8 + 0.156i)", values: { cRe: -0.8, cIm: 0.156 } },
    { id: "dendrite", name: "Dendrite (i)", values: { cRe: 0, cIm: 1 } },
    { id: "rabbit", name: "Douady rabbit", values: { cRe: -0.123, cIm: 0.745 } },
    { id: "sanmarco", name: "San Marco (−0.75)", values: { cRe: -0.75, cIm: 0 } },
    { id: "siegel", name: "Siegel disk", values: { cRe: -0.391, cIm: -0.587 } },
  ],
  // c travels round the circle |c| = 0.7885: the classic morphing Julia set.
  sweep: {
    periodMs: 40000,
    targets: [
      { key: "cRe", mode: "wave", min: -0.7885, max: 0.7885 },
      { key: "cIm", mode: "wave", min: -0.7885, max: 0.7885, phase: 0.25 },
    ],
  },
  // The catalog card's sample picture (contracts/thumbnail.md).
  thumbnail: {},
  // Quality (specs/005 contracts/quality.md): Low is at least 20% cheaper than High, measured: 61% on the real GPU (18 vs 46 ms). See specs/005-.../measurements.md.
  quality: { scale: { low: 0.5, medium: 1, high: 1 } },
  create(canvas, config, ctx) {
    return createJulia(canvas, config, ctx);
  },
};
