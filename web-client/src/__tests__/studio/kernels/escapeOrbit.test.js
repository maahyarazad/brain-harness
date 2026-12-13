// The reference orbits of the Mandelbrot and Julia GPU path (mandelbrot/orbit.js; contracts/fractals-webgl2.md §1),
// and the perturbation the shader runs against them, mirrored here in 32-bit floats (Math.fround) so the method is
// checked against the processor path's double-precision kernel before any GLSL runs.
//
// What is compared is what the picture shows: each pixel's palette index (or "inside"), as escapeView.js colors it.
// Near the boundary of the set a pixel's count depends on the last digits of its position: there the kernel itself
// changes when the point moves by a millionth of a pixel. Measured on 2026-12-13, 96 × 72 samples: float32
// perturbation differs from the kernel about as much as the kernel moved by 1/10,000 of a pixel does (worst view:
// "inside" flips 0.6%, index off by more than 2 on 5.7%, mean index difference 0.40), while plain float32
// arithmetic gets most pixels wrong at 10⁸.
import { escapeSteps, referenceOrbit, chooseReference, ORBIT_BAIL } from "../../../studio/visualizations/mandelbrot/orbit.js";
import { escapeBand } from "../../../studio/visualizations/mandelbrot/kernel.js";

const f = Math.fround;
const LOG2 = Math.log(2);
const W = 96;
const H = 72;

/**
 * The shader's loop (shaders/escape.frag.glsl) in float32: the pixel's difference from orbit A, rebased onto orbit B
 * (the orbit from 0) when |z| < |dz| or orbit A runs out. Returns the smooth escape value, or -1 if it never escapes.
 */
function perturbed({ orbitA, orbitB, d, julia, maxIter }) {
  const bail = 256;
  const dcx = julia ? 0 : f(d[0]);
  const dcy = julia ? 0 : f(d[1]);
  let dzx = julia ? f(d[0]) : 0;
  let dzy = julia ? f(d[1]) : 0;
  let orbit = orbitA;
  let m = 0;
  let zx = f(orbit[0] + dzx);
  let zy = f(orbit[1] + dzy);
  let r2 = f(f(zx * zx) + f(zy * zy));
  let i = 0;
  while (i < maxIter && r2 <= bail) {
    // dz = (2Z + dz)·dz + dc
    const ax = f(f(2 * orbit[2 * m]) + dzx);
    const ay = f(f(2 * orbit[2 * m + 1]) + dzy);
    const nx = f(f(f(ax * dzx) - f(ay * dzy)) + dcx);
    const ny = f(f(f(ax * dzy) + f(ay * dzx)) + dcy);
    dzx = nx;
    dzy = ny;
    m++;
    i++;
    zx = f(orbit[2 * m] + dzx);
    zy = f(orbit[2 * m + 1] + dzy);
    r2 = f(f(zx * zx) + f(zy * zy));
    if (r2 <= bail && (r2 < f(f(dzx * dzx) + f(dzy * dzy)) || m === orbit.length / 2 - 1)) {
      dzx = zx;
      dzy = zy;
      orbit = orbitB;
      m = 0;
    }
  }
  if (i >= maxIter) return -1;
  return Math.max(0, i + 1 - Math.log(Math.log(r2) / 2 / LOG2) / LOG2);
}

/** The palette index escapeView.js gives a smooth value (-1: inside, drawn as the background). */
const index = (v, maxIter) => (v < 0 ? -1 : Math.round(Math.sqrt(Math.min(1, Math.log(v + 1) / Math.log(maxIter + 1))) * 255));

function view({ cx, cy, zoom, maxIter, juliaC = null }) {
  const dx = 3 / zoom / Math.min(W, H);
  return { x0: cx - (W / 2) * dx, y0: cy + (H / 2) * dx, dx, pw: W, ph: H, maxIter, juliaC };
}

/** The processor path's picture of a view, as palette indices. */
function kernelIndices(v) {
  const band = escapeBand({ x0: v.x0, y0: v.y0, dx: v.dx, width: W, rowStart: 0, rowEnd: H, maxIter: v.maxIter, smooth: true, juliaC: v.juliaC });
  return Array.from(band.counts, (c) => index(c, v.maxIter));
}

/** How two pictures differ: "inside" flipped, index off by more than 2, and the mean index difference elsewhere. */
function difference(a, b) {
  let flipped = 0;
  let off = 0;
  let sum = 0;
  let both = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] < 0 !== b[i] < 0) flipped++;
    else if (a[i] >= 0) {
      const d = Math.abs(a[i] - b[i]);
      both++;
      sum += d;
      if (d > 2) off++;
    }
  }
  return { flipped: flipped / a.length, off: off / a.length, mean: sum / Math.max(1, both) };
}

// The α fixed point of z² + c for the spiral Julia set: repelling, so on the Julia set, with spirals at every scale.
const SPIRAL = [-0.8, 0.156];
const ALPHA = (() => {
  const [ar, ai] = [1 - 4 * SPIRAL[0], -4 * SPIRAL[1]];
  const r = Math.sqrt(Math.hypot(ar, ai));
  const a = Math.atan2(ai, ar) / 2;
  return [(1 - r * Math.cos(a)) / 2, (-r * Math.sin(a)) / 2];
})();
const SEAHORSE = [-0.743643887037158704752, 0.131825904205311970493];

describe("referenceOrbit", () => {
  test("follows Z → Z² + c from z0 in double precision, stored as float32 pairs", () => {
    expect([...referenceOrbit(0, 0, -1, 0, 6)]).toEqual([0, 0, -1, 0, 0, 0, -1, 0, 0, 0, -1, 0, 0, 0]);
    const o = referenceOrbit(0.5, 0.25, -0.8, 0.156, 3);
    let x = 0.5;
    let y = 0.25;
    for (let n = 1; n <= 3; n++) {
      [x, y] = [x * x - y * y - 0.8, 2 * x * y + 0.156];
      expect(o[2 * n]).toBe(f(x));
      expect(o[2 * n + 1]).toBe(f(y));
    }
  });

  test("stops at the first point past ORBIT_BAIL, which it keeps", () => {
    const o = referenceOrbit(0, 0, 1, 0, 100); // 0, 1, 2, 5, 26, 677, 458330
    const last = o.length / 2 - 1;
    expect(last).toBe(6);
    expect(o[2 * last] ** 2).toBeGreaterThan(ORBIT_BAIL);
    expect(o[2 * (last - 1)] ** 2).toBeLessThanOrEqual(ORBIT_BAIL);
  });
});

describe("chooseReference", () => {
  test("picks a sample that never escapes when the view has one", () => {
    const v = { x0: -2, y0: 1.2, dx: 3 / 400, pw: 400, ph: 320, maxIter: 300, juliaC: null };
    const ref = chooseReference(v);
    expect(escapeSteps(0, 0, ref.re, ref.im, 300, ORBIT_BAIL)).toBe(300);
    expect(Number.isInteger(ref.col) && Number.isInteger(ref.row)).toBe(true);
    expect(ref.re).toBe(v.x0 + ref.col * v.dx);
    expect(ref.im).toBe(v.y0 - ref.row * v.dx);
  });

  test("in a view with no point of the set, a sample whose orbit lasts at least as long as the center's", () => {
    for (const v of [
      { x0: 0.5, y0: 1, dx: 0.5 / 64, pw: 64, ph: 64, maxIter: 300, juliaC: null },
      { x0: -0.2, y0: 0.9, dx: 0.01 / 64, pw: 64, ph: 48, maxIter: 300, juliaC: null },
      { x0: 0.3, y0: 0.3, dx: 0.4 / 64, pw: 64, ph: 48, maxIter: 300, juliaC: [0.4, 0.4] }, // a Julia dust: nothing stays
    ]) {
      const ref = chooseReference(v);
      const steps = (re, im) => (v.juliaC ? escapeSteps(re, im, v.juliaC[0], v.juliaC[1], v.maxIter, ORBIT_BAIL) : escapeSteps(0, 0, re, im, v.maxIter, ORBIT_BAIL));
      const center = steps(v.x0 + Math.floor(v.pw / 2) * v.dx, v.y0 - Math.floor(v.ph / 2) * v.dx);
      expect(steps(ref.re, ref.im)).toBeGreaterThanOrEqual(center);
      expect(ref.col).toBeGreaterThanOrEqual(0);
      expect(ref.col).toBeLessThan(v.pw);
      expect(ref.row).toBeGreaterThanOrEqual(0);
      expect(ref.row).toBeLessThan(v.ph);
    }
  });
});

describe("perturbation in 32-bit floats against the kernel in double precision", () => {
  function perturbedIndices(v) {
    const ref = chooseReference(v);
    const orbitA = v.juliaC ? referenceOrbit(ref.re, ref.im, v.juliaC[0], v.juliaC[1], v.maxIter) : referenceOrbit(0, 0, ref.re, ref.im, v.maxIter);
    const orbitB = v.juliaC ? referenceOrbit(0, 0, v.juliaC[0], v.juliaC[1], v.maxIter) : orbitA;
    const out = [];
    for (let row = 0; row < H; row++) {
      for (let col = 0; col < W; col++) {
        const d = [(col - ref.col) * v.dx, (ref.row - row) * v.dx];
        out.push(index(perturbed({ orbitA, orbitB, d, julia: Boolean(v.juliaC), maxIter: v.maxIter }), v.maxIter));
      }
    }
    return out;
  }

  test.each([
    ["the whole set", { cx: -0.6, cy: 0, zoom: 1, maxIter: 300 }],
    ["Seahorse Valley at 10⁴", { cx: -0.743643887, cy: 0.131825904, zoom: 1e4, maxIter: 600 }],
    ["Seahorse Valley at 10⁸", { cx: SEAHORSE[0], cy: SEAHORSE[1], zoom: 1e8, maxIter: 2000 }],
    ["Seahorse Valley at 10¹¹", { cx: SEAHORSE[0], cy: SEAHORSE[1], zoom: 1e11, maxIter: 5000 }],
    ["Seahorse Valley at 10¹³ (the zoom limit)", { cx: SEAHORSE[0], cy: SEAHORSE[1], zoom: 1e13, maxIter: 5000 }],
    ["the spiral Julia set", { cx: 0, cy: 0, zoom: 1, maxIter: 300, juliaC: SPIRAL }],
    ["the spiral Julia set at 10⁴, on a spiral", { cx: ALPHA[0], cy: ALPHA[1], zoom: 1e4, maxIter: 1000, juliaC: SPIRAL }],
    ["the spiral Julia set at 10⁸, on a spiral", { cx: ALPHA[0], cy: ALPHA[1], zoom: 1e8, maxIter: 2000, juliaC: SPIRAL }],
    ["the Douady rabbit at 10⁶", { cx: 0.1, cy: 0.6, zoom: 1e6, maxIter: 1000, juliaC: [-0.123, 0.745] }],
  ])("%s: the picture matches the kernel's", (_name, spec) => {
    const v = view(spec);
    const cpu = kernelIndices(v);
    expect(cpu.filter((k) => k >= 0).length / cpu.length, "the view has escaping points to compare").toBeGreaterThan(0.05);
    const { flipped, off, mean } = difference(perturbedIndices(v), cpu);
    expect(flipped, "share of pixels inside in one picture and outside in the other").toBeLessThanOrEqual(0.015);
    expect(off, "share of pixels whose color index is off by more than 2").toBeLessThanOrEqual(0.08);
    expect(mean, "mean color-index difference").toBeLessThanOrEqual(0.6);
  });

  test("plain 32-bit floats would not do: at 10⁸ the picture is wrong without perturbation", () => {
    const v = view({ cx: SEAHORSE[0], cy: SEAHORSE[1], zoom: 1e8, maxIter: 2000 });
    const plain = [];
    for (let row = 0; row < H; row++) {
      for (let col = 0; col < W; col++) {
        const cRe = f(v.x0 + col * v.dx);
        const cIm = f(v.y0 - row * v.dx);
        let x = 0;
        let y = 0;
        let r2 = 0;
        let i = 0;
        while (i < v.maxIter && r2 <= 256) {
          [x, y] = [f(f(f(x * x) - f(y * y)) + cRe), f(f(f(2 * x) * y) + cIm)];
          r2 = f(f(x * x) + f(y * y));
          i++;
        }
        plain.push(index(i < v.maxIter ? Math.max(0, i + 1 - Math.log(Math.log(r2) / 2 / LOG2) / LOG2) : -1, v.maxIter));
      }
    }
    const { flipped, off } = difference(plain, kernelIndices(v));
    expect(flipped + off).toBeGreaterThan(0.3);
  });
});
