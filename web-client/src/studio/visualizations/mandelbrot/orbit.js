// Reference orbits for the Mandelbrot and Julia GPU path (specs/006-sync-audio-visual/contracts/fractals-webgl2.md §1).
//
// A graphics card computes in 32-bit floats: about 7 digits, while the processor path's kernel uses doubles (about 16)
// and can zoom to 10¹³. So the GPU path uses perturbation. One point of the view, the reference, is iterated here in
// double precision, and its orbit Z₀, Z₁, … is handed to the shader. Each pixel then iterates only its difference from
// the reference, dz, which stays small for a long time, and a 32-bit float carries 7 digits of the difference itself
// rather than of the whole number. When the difference stops being small (|z| < |dz|), or the reference's orbit runs
// out, the pixel continues against the orbit from 0 ("rebasing"), which removes the glitches of plain perturbation.

/** The orbit is kept up to and including its first point with |Z|² past this: well past any pixel's bailout (256). */
export const ORBIT_BAIL = 1e6;
/** Orbit points per row of the orbit texture. */
export const ORBIT_COLUMNS = 1024;

/** The main cardioid and the period-2 bulb of the Mandelbrot set (as kernel.js tests them). */
function insideKnownBulb(x, y) {
  const xq = x - 0.25;
  const y2 = y * y;
  const q = xq * xq + y2;
  if (q * (q + xq) <= 0.25 * y2) return true;
  return (x + 1) * (x + 1) + y2 <= 0.0625;
}

/** Steps before |z|² passes `bail`, from z0 under z → z² + c, in double precision; maxIter if it never does. */
export function escapeSteps(zRe, zIm, cRe, cIm, maxIter, bail) {
  let x = zRe;
  let y = zIm;
  let i = 0;
  while (i < maxIter && x * x + y * y <= bail) {
    const nx = x * x - y * y + cRe;
    y = 2 * x * y + cIm;
    x = nx;
    i++;
  }
  return i;
}

/**
 * The orbit Z₀ = z0, Zₙ₊₁ = Zₙ² + c, iterated in double precision and stored as float32 pairs (re, im): at most
 * maxIter + 1 points, ending early at the first point with |Z|² past ORBIT_BAIL.
 */
export function referenceOrbit(z0Re, z0Im, cRe, cIm, maxIter) {
  const out = new Float32Array(2 * (maxIter + 1));
  let x = z0Re;
  let y = z0Im;
  let n = 0;
  for (;;) {
    out[2 * n] = x;
    out[2 * n + 1] = y;
    if (n === maxIter || x * x + y * y > ORBIT_BAIL) break;
    const nx = x * x - y * y + cRe;
    y = 2 * x * y + cIm;
    x = nx;
    n++;
  }
  return out.subarray(0, 2 * (n + 1));
}

/**
 * The reference for a pass: among a 9 × 9 grid of the pass's sample points and its center, the one whose orbit lasts
 * longest, so pixels rebase as seldom as possible. They are tried nearest the center first, which wins ties, and the
 * first that never escapes ends the search (often the first one tried: the cost is then one orbit).
 * @param {{ x0: number, y0: number, dx: number, pw: number, ph: number, maxIter: number, juliaC: number[] | null }} pass
 *   x0, y0: the world point of sample (0, 0) (the top left); rows go down, the imaginary axis up
 * @returns {{ col: number, row: number, re: number, im: number }} the sample point and its world coordinates
 */
export function chooseReference({ x0, y0, dx, pw, ph, maxIter, juliaC }) {
  const cols = new Set([Math.floor(pw / 2)]);
  const rows = new Set([Math.floor(ph / 2)]);
  for (let k = 0; k < 9; k++) {
    cols.add(Math.min(pw - 1, Math.floor(((k + 0.5) * pw) / 9)));
    rows.add(Math.min(ph - 1, Math.floor(((k + 0.5) * ph) / 9)));
  }
  const candidates = [];
  for (const row of rows) for (const col of cols) candidates.push({ col, row, off: (col - pw / 2) ** 2 + (row - ph / 2) ** 2 });
  candidates.sort((a, b) => a.off - b.off);
  let best = null;
  for (const { col, row } of candidates) {
    const re = x0 + col * dx;
    const im = y0 - row * dx;
    let steps;
    if (juliaC) steps = escapeSteps(re, im, juliaC[0], juliaC[1], maxIter, ORBIT_BAIL);
    else steps = insideKnownBulb(re, im) ? maxIter : escapeSteps(0, 0, re, im, maxIter, ORBIT_BAIL);
    if (!best || steps > best.steps) best = { col, row, re, im, steps };
    if (steps >= maxIter) break;
  }
  return { col: best.col, row: best.row, re: best.re, im: best.im };
}
