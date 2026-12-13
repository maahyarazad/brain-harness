// Escape time for the Mandelbrot and Julia sets, by perturbation (contracts/fractals-webgl2.md §1).
//
// One fragment is one sample of a pass. A 32-bit float has about 7 digits, too few for a deep zoom, so a sample does
// not iterate z itself: it iterates dz, its difference from a reference orbit Z that orbit.js iterated in double
// precision:   z = Z + dz,   dz' = (2Z + dz)·dz + dc.
// dz is small for a long time, and a float carries 7 digits of the difference itself. When the sample's z gets
// smaller than dz, or orbit A runs out, the sample goes on against orbit B from its start (Zhuoran's rebasing):
// dz = z, m = 0. That keeps dz small, and removes the glitches of plain perturbation.
//   Mandelbrot: z₀ = 0, c = the sample; orbit A is the reference point's, from 0, and orbit B is the same orbit.
//   Julia: z₀ = the sample, c fixed (dc = 0); orbit A starts at the reference point, orbit B at 0.
// The colors are escapeView.js colorize's: smooth or plain counts, log-scaled, square-rooted, a palette entry.
// Before this file: `const int ORBIT_COLUMNS = …;` (escapeGpu.js).

uniform sampler2D uOrbit;   // RGBA32F: .xy orbit A, .zw orbit B, point m at (m % ORBIT_COLUMNS, m / ORBIT_COLUMNS)
uniform int uLengthA;       // the points of orbit A (≤ uMaxIter + 1)
uniform int uLengthB;
uniform int uJulia;         // 1: Julia, 0: Mandelbrot
uniform vec2 uRef;          // the reference's sample: column, row (rows from the top)
uniform float uDx;          // world units per sample
uniform vec2 uRefPoint;     // the reference point, for the bulb test (Mandelbrot)
uniform int uRows;          // the pass's rows: row r is drawn at GL row uRows − 1 − r, so the picture is upright
uniform int uMaxIter;
uniform int uSmooth;        // 1: smooth coloring (bail-out 256), 0: plain counts (bail-out 4)
uniform sampler2D uPalette; // 256 × 1
uniform vec3 uBackground;   // points that never escape
out vec4 fragColor;

// kernel.js's test for the main cardioid and the period-2 bulb, kept a little inside them: a sample's position is
// only good to about 1e-7 here, and a point called inside is never iterated. Points in the margin are iterated (and
// never escape), so the margin costs time, never a pixel.
const float BULB_MARGIN = 1e-5;
bool insideKnownBulb(vec2 c) {
  float xq = c.x - 0.25;
  float y2 = c.y * c.y;
  float q = xq * xq + y2;
  if (q * (q + xq) <= 0.25 * y2 - BULB_MARGIN) return true;
  return (c.x + 1.0) * (c.x + 1.0) + y2 <= 0.0625 - BULB_MARGIN;
}

vec2 orbitPoint(int m, bool b) {
  vec4 t = texelFetch(uOrbit, ivec2(m % ORBIT_COLUMNS, m / ORBIT_COLUMNS), 0);
  return b ? t.zw : t.xy;
}

void main() {
  int col = int(gl_FragCoord.x);
  int row = uRows - 1 - int(gl_FragCoord.y);
  vec2 d = vec2(float(col) - uRef.x, uRef.y - float(row)) * uDx;
  bool julia = uJulia == 1;
  if (!julia && insideKnownBulb(uRefPoint + d)) {
    fragColor = vec4(uBackground, 1.0);
    return;
  }
  float bail = uSmooth == 1 ? 256.0 : 4.0;
  vec2 dc = julia ? vec2(0.0) : d;
  vec2 dz = julia ? d : vec2(0.0);
  bool onB = false;
  int len = uLengthA;
  int m = 0;
  vec2 Z = orbitPoint(0, false);
  vec2 z = Z + dz;
  float r2 = dot(z, z);
  int i = 0;
  while (i < uMaxIter && r2 <= bail) {
    vec2 a = 2.0 * Z + dz;
    dz = vec2(a.x * dz.x - a.y * dz.y, a.x * dz.y + a.y * dz.x) + dc;
    m++;
    i++;
    Z = orbitPoint(m, onB);
    z = Z + dz;
    r2 = dot(z, z);
    if (r2 <= bail && (r2 < dot(dz, dz) || m == len - 1)) {
      dz = z;
      m = 0;
      onB = true;
      len = uLengthB;
      Z = vec2(0.0); // orbit B starts at 0
    }
  }
  if (i >= uMaxIter) {
    fragColor = vec4(uBackground, 1.0);
    return;
  }
  float t;
  if (uSmooth == 1) {
    float v = max(0.0, float(i) + 1.0 - log2(0.5 * log2(r2)));
    t = log(v + 1.0) / log(float(uMaxIter) + 1.0);
  } else {
    t = float(i) / float(uMaxIter);
  }
  int k = int(floor(sqrt(min(1.0, t)) * 255.0 + 0.5));
  fragColor = vec4(texelFetch(uPalette, ivec2(k, 0), 0).rgb, 1.0);
}
