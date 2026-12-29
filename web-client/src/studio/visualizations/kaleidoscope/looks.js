// The looks the kaleidoscope passes through in its 9-second cycle, matched by eye to kaleidoscope_sample.mp4
// (specs/007-kaleidoscope-random/research.md R2). Pure data and interpolation. The order of the numbers is LOOK_FIELDS,
// which is the order picture() in shaders/kaleidoscope.frag.glsl unpacks them in.

/** One cycle at speed 1, in seconds (the video repeats every 270 frames at 30 fps). */
export const CYCLE_S = 9;

/** Tones (bg, body, windowTone, roseTone, rim) are palette positions; sizes scale the shapes; the rest are amounts, 0 to 1. */
export const LOOK_FIELDS = ["bg", "lines", "body", "size", "window", "windowTone", "spikes", "blooms", "sprigs", "heart", "roseTone", "roseSize", "petals", "cream", "chain", "buds", "gold", "glow", "soft", "rim"];

// [where in the cycle it is reached (0 to 1), its numbers]
export const LOOKS = [
  [0.015, [0.1, 0.5, 0.24, 1.05, 0.1, 0.26, 0.55, 0.25, 0.0, 0.4, 0.42, 0.175, 0.6, 0.9, 0.65, 0.95, 1.0, 0.0, 0.1, 0.78]],
  [0.075, [0.79, 0.2, 0.32, 1.05, 0.11, 0.76, 0.85, 0.0, 0.0, 0.0, 0.36, 0.17, 0.5, 0.7, 1.0, 1.0, 0.25, 0.0, 0.15, 0.4]],
  [0.17, [0.77, 0.3, 0.36, 0.95, 0.13, 0.78, 0.5, 0.0, 0.0, 0.0, 0.38, 0.18, 0.3, 0.0, 1.0, 0.95, 0.0, 0.0, 0.4, 0.2]],
  [0.25, [0.5, 0.3, 0.79, 2.1, 0.0, 0.79, 0.2, 0.12, 0.0, 0.2, 0.4, 0.195, 0.4, 0.0, 0.2, 0.85, 0.12, 0.05, 0.25, 0.12]],
  [0.33, [0.55, 0.4, 0.76, 1.75, 0.04, 0.68, 0.35, 0.2, 0.5, 0.6, 0.46, 0.2, 0.7, 0.0, 0.15, 0.6, 0.0, 0.1, 0.12, 0.15]],
  [0.43, [0.62, 0.5, 0.08, 1.0, 0.195, 0.63, 0.6, 0.1, 0.15, 0.0, 0.52, 0.18, 0.6, 0.0, 0.0, 0.3, 0.0, 0.35, 0.2, 0.4]],
  [0.5, [0.69, 0.7, 0.05, 1.05, 0.185, 0.65, 0.2, 0.55, 0.4, 0.1, 0.4, 0.17, 0.7, 0.0, 0.0, 0.1, 0.0, 0.9, 0.0, 0.22]],
  [0.57, [0.78, 0.5, 0.05, 1.4, 0.1, 0.76, 0.4, 0.9, 0.8, 0.2, 0.36, 0.165, 0.6, 0.3, 0.0, 0.0, 0.0, 0.5, 0.0, 0.3]],
  [0.62, [0.78, 0.15, 0.04, 1.95, 0.04, 0.8, 1.0, 1.0, 0.0, 0.0, 0.31, 0.165, 0.2, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5]],
  [0.7, [0.78, 0.7, 0.05, 1.1, 0.13, 0.77, 0.3, 0.35, 0.9, 0.7, 0.7, 0.175, 0.4, 0.1, 0.0, 0.0, 0.0, 0.7, 0.0, 0.24]],
  [0.78, [0.8, 1.0, 0.05, 0.92, 0.185, 0.72, 0.0, 0.12, 1.0, 1.0, 0.7, 0.175, 0.6, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.24]],
  [0.88, [0.72, 0.8, 0.05, 0.92, 0.19, 0.67, 0.0, 0.2, 0.5, 0.6, 0.5, 0.19, 0.9, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.24]],
  [0.955, [0.65, 0.5, 0.05, 0.98, 0.195, 0.65, 0.0, 0.4, 0.0, 0.1, 0.55, 0.215, 1.0, 0.0, 0.0, 0.0, 0.0, 0.8, 0.0, 0.24]],
];

/** The look at `phase` (in cycles; any number): an eased blend of the two looks around it. */
export function lookAt(phase) {
  const p = phase - Math.floor(phase);
  let i = LOOKS.length - 1; // before the first look: still leaving the last one
  for (let k = 0; k < LOOKS.length && LOOKS[k][0] <= p; k++) i = k;
  const [start, from] = LOOKS[i];
  const [end, to] = LOOKS[(i + 1) % LOOKS.length];
  const x = ((p - start + 1) % 1) / ((end - start + 1) % 1);
  const f = x * x * (3 - 2 * x);
  return from.map((v, k) => v + (to[k] - v) * f);
}
