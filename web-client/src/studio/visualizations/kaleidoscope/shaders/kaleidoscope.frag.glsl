// The kaleidoscope's picture, in one pass (specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md).
// The screen is folded by mirrors into one small cell; picture() draws that cell from the look's numbers
// (looks.js: uLook) as a "tone", a position on the palette; shade() colours it and adds the drifting embers.
// LOOK_SIZE is defined by renderer.js.
in vec2 vUv;
out vec4 outColor;
uniform vec2 uRes;
uniform float uZoom, uAngle, uSegments, uClock, uPhase, uWarp, uDetail, uSaturation, uContrast, uSparks, uShift, uSamples, uOpacity;
uniform vec3 uVoice;
uniform float uLook[LOOK_SIZE];
uniform sampler2D uPalette;

const float PI = 3.14159265;
const vec2 CELL = vec2(0.5, 0.70);      // the mirrors: x = 0, 0.5 and y = 0, 0.70
const vec2 TOP = vec2(0.0, 0.335);      // the lobes of the central diamond
const vec2 SIDE = vec2(0.345, 0.0);
const vec2 ROSE = vec2(0.5, 0.53);      // the rosettes on the side mirrors
float px;                               // one output pixel, in picture units

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec2 mirror(vec2 p, vec2 c) { return abs(mod(p + c, 2.0 * c) - c); }
float tri(float x) { return abs(fract(x) - 0.5) * 2.0; }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
/** Coverage of the inside of a distance field, "soft" units wide. */
float fill(float d, float soft) { return 1.0 - smoothstep(-px - soft, px + soft, d); }
float line(float d, float w, float soft) { return fill(abs(d) - w, soft); }
/** p folded into one of n mirrored sectors around the origin, the sector's axis along +y. */
vec2 petalFold(vec2 p, float n) {
  float a = atan(p.x, p.y), s = 2.0 * PI / n;
  a = abs(mod(a + 0.5 * s, s) - 0.5 * s);
  return length(p) * vec2(sin(a), cos(a));
}
/** A pointed leaf from the origin along +y. */
float leaf(vec2 p, float len, float w) {
  float t = clamp(p.y / len, 0.0, 1.0);
  return max(abs(p.x) - w * sin(PI * pow(t, 0.75)), max(-p.y, p.y - len)) * 0.8;
}
float flower(vec2 p, float n, float inner, float len, float w) { return leaf(petalFold(p, n) - vec2(0.0, inner), len, w); }
/** A sprig: a stem along +y with pairs of leaves that shorten towards the tip. */
float sprig(vec2 p, float len) {
  p.x = abs(p.x);
  float d = max(p.x - len * 0.022, max(-p.y, p.y - len));
  for (int i = 0; i < 4; i++) {
    float t = float(i) / 4.0;
    vec2 q = rot(-0.62) * (p - vec2(0.0, len * (0.05 + 0.72 * t)));
    d = min(d, leaf(q, len * (0.52 - 0.24 * t), len * 0.062));
  }
  return min(d, leaf(p - vec2(0.0, len * 0.72), len * 0.38, len * 0.062));
}

/** Distance to the flat sides of a regular n-gon. */
float ngon(vec2 p, float n, float r) { return petalFold(p, n).y - r; }
/** Shards: the cell folded into itself again and again, a small kaleidoscope inside the large one. */
vec2 shards(vec2 p, float turn) {
  float k = 1.0, leafy = 1e3, line = 1e3;
  p *= 4.6;
  for (int i = 0; i < 5; i++) {
    p = abs(p) - vec2(0.40, 0.33);
    p = rot(turn + float(i) * 0.35) * p;
    p *= 1.42; k *= 1.42;
    leafy = min(leafy, leaf(p + vec2(0.0, 0.34), 0.68, 0.17) / k);
    line = min(line, abs(p.x) / k);
  }
  return vec2(leafy, line) / 4.6;
}

/** The picture's tone (a palette position) at a folded point q in one mirror cell. */
float picture(vec2 q) {
  float bg = uLook[0], lines = uLook[1], cTone = uLook[2], size = uLook[3], hole = uLook[4];
  float holeTone = uLook[5], spikes = uLook[6], blooms = uLook[7], sprigs = uLook[8], heart = uLook[9];
  float rTone = uLook[10], rSize = uLook[11], rPetals = uLook[12], cream = uLook[13], chain = uLook[14];
  float dark = uLook[15], gold = uLook[16], glow = uLook[17], soft = uLook[18] * 0.012, rim = uLook[19];

  // A slow wobble inside the cell. It is zero on the mirrors, so the picture stays seamless.
  vec2 m = sin(PI * q / CELL);
  vec2 drift = 0.7 * vec2(cos(uShift), sin(uShift)); // a circle, so the cycle closes without a jump
  vec2 w = vec2(noise(q * 7.0 + drift), noise(q * 7.0 + 31.0 - drift.yx)) - 0.5;
  q += w * 0.055 * uWarp * m;

  float ph = uShift;
  float r = length(q), a = atan(q.x, q.y);
  // The central body: lobes at the top and side joined by thick arms, solid or with a window in the middle.
  float arms = seg(q, TOP, SIDE) - 0.055 * size;
  float lobes = min(ngon(q - TOP, 5.0, 0.092 * size), ngon((q - SIDE).yx, 5.0, 0.092 * size));
  float knot = ngon(rot(0.785) * (q - vec2(0.185, 0.18)), 4.0, 0.078 * size);
  vec2 sh = shards(q, 0.95 + 0.16 * sin(ph));
  float body = smin(smin(arms, lobes, 0.025), knot, 0.012);
  float solid = body;
  if (q.x / SIDE.x + q.y / TOP.y < 1.0) solid = -min(0.24 * (1.0 - q.x / SIDE.x - q.y / TOP.y) + 0.05, 0.2);
  float scallop = (tri(a * 9.0 / PI + 0.5) - 0.5) * 0.016 + clamp(sh.x, -0.004, 0.012) * (0.4 + 1.2 * chain + spikes);
  float window = r * (1.0 + 0.07 * cos(8.0 * a)) - hole + scallop * 0.5;
  float d = max(min(solid, body), -window);
  float outer = min(solid, body);
  float teeth = tri(a * 14.0 / PI) * 0.03 * spikes;
  float edge = d + scallop - 0.004 - teeth * smoothstep(0.02, -0.01, abs(outer) - 0.03);

  vec2 rp = q - ROSE;
  float rr = length(rp), ra = atan(rp.x, rp.y);
  float rosette = rr - rSize * (1.0 + 0.035 * cos(ra * 22.0));

  // Background: fine contour lines that follow both shapes, and a painterly unevenness.
  float field = smin(max(outer, 0.0), max(rosette, 0.0), 0.12);
  float t = bg + (noise(q * 22.0) - 0.5) * 0.035 + (noise(q * 90.0) - 0.5) * 0.02;
  t = mix(t, bg - 0.13, fill(sh.x, soft) * (0.45 + 0.55 * sprigs));
  t = mix(t, bg + 0.05, line(sh.x - 0.004, 0.0009, soft) * lines * 0.7);
  float ripple = field * 95.0 * uDetail + 1.6 * noise(q * 26.0 + 3.0) + uPhase;
  t += lines * 0.13 * (smoothstep(0.25, 0.0, abs(fract(ripple) - 0.5) - 0.02) - 0.35) * smoothstep(0.0, 0.02, field);
  // Lozenges between two bodies, on the horizontal mirror y = 0.70.
  vec2 lz = vec2(abs(q.x - 0.235), 0.70 - q.y);
  float loz = length(vec2(lz.x / 0.125, lz.y / 0.047)) - 1.0 + 0.13 * cos(lz.x * 130.0);
  t = mix(t, bg - 0.27, fill(loz * 0.05, soft) * (0.10 + 0.90 * rPetals));
  t = mix(t, bg + 0.02, fill(flower(vec2(mod(lz.x + 0.024, 0.048) - 0.024, lz.y), 2.0, 0.0, 0.036, 0.015), soft) * step(lz.x, 0.072));

  // Sprigs that stand on the outside of the body and around the rosettes.
  if (sprigs > 0.01 && rosette > -0.02 && outer > -0.05) {
    float n = 20.0, s = PI / n;
    float ak = (floor(a / s) + 0.5) * s;
    vec2 dir = vec2(sin(ak), cos(ak));
    float reach = 1.0 / (sin(ak) / SIDE.x + cos(ak) / TOP.y) + 0.075 * size + 0.035 * abs(cos(2.0 * ak));
    vec2 sp = q - dir * reach;
    sp = vec2(dot(sp, vec2(dir.y, -dir.x)), dot(sp, dir));
    t = mix(t, 0.03, fill(sprig(sp, 0.088), soft) * sprigs);
    vec2 gp = petalFold(rp, 22.0) - vec2(0.0, rSize + 0.012);
    t = mix(t, 0.05, fill(sprig(gp, 0.062), soft) * sprigs * 0.8);
  }
  // Broken, spiky growth close to the body.
  t = mix(t, 0.05, fill(max(sh.x - 0.002, outer - 0.075), soft) * clamp(spikes + chain * 0.8 + sprigs * 0.5 - glow * 0.4, 0.0, 1.0));
  // A dark halo outside the body.
  t -= glow * 0.34 * exp(-max(d, 0.0) * 26.0);

  // Rosettes: rings, petals and a pale core. (Each group is skipped where its shape cannot reach: this is most pixels.)
  if (rosette < 0.07) {
    float inR = fill(rosette, soft);
    float rt = rTone + 0.05 * sin(rr * 210.0 * uDetail) + 0.10 * (1.0 - smoothstep(0.0, rSize, rr));
    vec2 pf = petalFold(rp, 28.0);
    rt = mix(rt, rTone - 0.16, fill(sh.x + 0.001, soft) * 0.5);
    rt = mix(rt, rTone - 0.24, fill(leaf(pf - vec2(0.0, rSize * 0.38), rSize * 0.62, 0.0155), soft) * rPetals);
    rt = mix(rt, rTone + 0.16, line(rr - rSize * 0.70, 0.0022, soft) * 0.7);
    rt = mix(rt, 0.10, line(rosette + 0.006, 0.0035, soft) * 0.8);
    rt = mix(rt, 0.08, fill(length(petalFold(rp, 34.0) - vec2(0.0, rSize)) - 0.008, soft) * (0.35 + 0.65 * spikes));
    float core = fill(rr - rSize * 0.42, soft) * cream;
    rt = mix(rt, 0.98, core * (0.35 + 0.65 * fill(leaf(petalFold(rp, 24.0), rSize * 0.42, 0.0055), soft)));
    rt = mix(rt, 0.06, line(rr - rSize * 0.45, 0.006, soft) * cream);
    t = mix(t, rt, inR);
    // Beads or triangles around them.
    vec2 bf = petalFold(rp, 26.0) - vec2(0.0, rSize + 0.026);
    t = mix(t, 0.03, fill(max(abs(bf.x) * 1.7 + bf.y, -bf.y) - 0.016, soft) * spikes);
  }

  // Large spikes around the body.
  float ta = tri(a * 11.0 / PI), tooth = outer - 0.012 - 0.042 * ta;
  t = mix(t, 0.02, fill(max(tooth, 0.012 - outer) * 0.5, soft) * smoothstep(0.35, 0.9, spikes));

  // The window's inside and its little star of sprigs.
  t = mix(t, holeTone + (noise(q * 40.0) - 0.5) * 0.04 + lines * 0.05 * sin(r * 260.0), fill(window, soft) * fill(solid, 0.0));
  vec2 hp = petalFold(q, 8.0);
  if (heart > 0.01 && r < 0.3) t = mix(t, 0.02, fill(sprig(hp - vec2(0.0, 0.014), hole * 0.80), soft) * heart);
  t -= glow * 0.30 * exp(-max(window * -1.0, 0.0) * 40.0) * fill(window, 0.0) * fill(solid, 0.0);

  // The body, its rim, facets and blooms.
  float inB = fill(edge, soft);
  if (inB > 0.0) {
    float bt = cTone + (noise(q * 30.0) - 0.5) * 0.05;
    bt += 0.11 * line(abs(knot) - 0.012, 0.003, soft) + 0.12 * line(abs(lobes + 0.02) - 0.012, 0.003, soft);
    bt = mix(bt, cTone + 0.13, line(edge + 0.018, 0.0032, soft));
    bt = mix(bt, rim, line(edge + 0.005, 0.0032, soft));
    float fl = 1e3;
    fl = min(fl, flower(q - TOP, 10.0, 0.010, 0.062, 0.0125));
    fl = min(fl, flower(q - SIDE, 10.0, 0.010, 0.062, 0.0125));
    fl = min(fl, flower(rot(0.78) * (q - vec2(0.19, 0.175)), 8.0, 0.010, 0.052, 0.012));
    float fl2 = 1e3;
    fl2 = min(fl2, flower(q - vec2(0.105, 0.27), 6.0, 0.007, 0.046, 0.011));
    fl2 = min(fl2, flower(q - vec2(0.27, 0.095), 6.0, 0.007, 0.046, 0.011));
    fl2 = min(fl2, flower(q - vec2(0.09, 0.115), 6.0, 0.006, 0.040, 0.010));
    fl2 = min(fl2, flower(q - vec2(0.0, 0.195), 6.0, 0.006, 0.044, 0.010));
    fl2 = min(fl2, flower(q - vec2(0.20, 0.0), 6.0, 0.006, 0.044, 0.010));
    bt = mix(bt, cTone + 0.24, fill(sh.x - 0.001, soft) * smoothstep(0.2, 0.9, blooms));
    bt = mix(bt, cTone + 0.10, line(sh.x - 0.004, 0.0012, soft) * 0.8);
    bt = mix(bt, 0.62, fill(fl, soft) * blooms);
    bt = mix(bt, 0.46, fill(fl2, soft) * smoothstep(0.35, 0.9, blooms));
    bt = mix(bt, 0.80, fill(fl + 0.004, soft) * smoothstep(0.5, 1.0, blooms));
    t = mix(t, bt, inB);
  }

  // A chain of links around the window, with dark buds at the four points.
  float ring = seg(q, TOP * 0.96, SIDE * 0.96);
  float links = abs(ring - 0.022 - 0.012 * cos((q.x - q.y) * 62.0)) - 0.011;
  t = mix(t, 0.80, fill(links, soft) * chain);
  float bud = min(max(length((q - TOP * 0.98) * vec2(1.0, 0.8)) - 0.052, -(q.y - TOP.y + 0.045)), max(length((q - SIDE) * vec2(0.8, 1.0)) - 0.052, -(q.x - SIDE.x + 0.045)));
  bud += 0.012 * (tri(a * 40.0 / PI) - 0.5);
  t = mix(t, 0.02, fill(bud, soft) * dark);

  // Gold and cream lines zigzagging over everything.
  if (gold > 0.01) {
    float z = abs(ring - 0.075 - 0.05 * tri((q.x - q.y) * 9.0)) - 0.0060;
    float z2 = abs(rr - rSize - 0.05 - 0.03 * tri(ra * 12.0 / PI)) - 0.0035;
    float lace = abs(noise(q * 46.0) - 0.5) - 0.055;
    t = mix(t, 0.97, fill(lace * 0.02, soft) * gold * 0.75 * smoothstep(0.0, 0.03, field));
    t = mix(t, 0.93, fill(z, soft) * smoothstep(0.1, 0.9, gold));
    t = mix(t, 0.97, fill(z2, soft) * gold);
  }
  return t;
}

vec3 shade(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 1.7586 / uZoom;
  vec2 s = p;
  p *= 1.0 - min(0.42 * uVoice.x, 0.75) * exp(-dot(p, p) * 5.0);   // low sounds swell the centre; under 1, so it never folds over
  p = rot(uAngle) * p;
  if (uSegments > 4.5) p = petalFold(p, uSegments);     // four is what the mirrors already give
  float t = picture(mirror(p, CELL));
  t = clamp((t - 0.5) * uContrast + 0.5, 0.004, 0.996);
  vec3 c = texture(uPalette, vec2(t, 0.5)).rgb;
  // Embers that drift upwards over the mirrored picture.
  float e = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = 9.0 + 5.0 * float(i);
    vec2 g = s * k + vec2(0.35 * sin(uClock * 0.4 + float(i)), -uClock * (0.35 + 0.2 * float(i)));
    vec2 id = floor(g), f = fract(g) - 0.5;
    float h = hash(id + 17.0 * float(i));
    f -= (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
    f = rot(h * 6.0) * f;
    float on = step(1.0 - 0.10 * uSparks - min(0.5 * uVoice.z, 0.8), h);
    e += on * smoothstep(0.075, 0.0, length(f * vec2(1.0, 1.9))) * (0.55 + 0.45 * sin(uClock * 5.0 + h * 90.0));
  }
  vec3 ember = texture(uPalette, vec2(0.92, 0.5)).rgb * 1.15;
  c = mix(c, ember, clamp(e, 0.0, 1.0) * 0.8);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(vec3(l), c, uSaturation) * (1.0 + min(0.18 * uVoice.y, 0.3));
}

void main() {
  px = 1.7586 / (uRes.y * uZoom) * 0.75;
  // One sample, or the mean of four. shade() is written here once, in a loop: Windows' shader compiler writes out every
  // call in full, and took 14 seconds for five of them, in which the page stood still (specs/010-studio-library-wiki).
  int n = uSamples > 1.5 ? 4 : 1;
  vec2 o = n > 1 ? 0.25 / uRes : vec2(0.0);
  vec3 c = vec3(0.0);
  for (int i = 0; i < n; i++) c += shade(vUv + o * vec2((i & 1) == 0 ? 1.0 : -1.0, i < 2 ? 1.0 : -1.0));
  outColor = vec4(c / float(n), uOpacity);              // under 1 while one look fades over another
}
