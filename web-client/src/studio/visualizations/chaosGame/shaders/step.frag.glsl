// One step of every walker of the chaos game (contracts/fractals-webgl2.md §2): pick a target at random, again (up to
// 50 times) while the corner rule forbids it, then jump the jump ratio of the way toward it. kernel.js chaosPoints does
// the same for the processor path's one walker. Before this file: WALKER_COLUMNS and hash.glsl (ifsGpu.js).

uniform sampler2D uState;     // x, y, the last target (−1 before the first), 0
uniform float uTargets[22];   // x, y of each target in the unit box: the corners, then the center when it is one
uniform int uTargetCount;     // the corners, and 1 more with the center
uniform int uCorners;
uniform float uRatio;         // the jump ratio
uniform int uRule;            // 0 any corner, 1 never the same corner twice, 2 never a neighbor of the last corner
uniform int uStep;            // which step this is, for the random numbers
out vec4 fragColor;

void main() {
  ivec2 cell = walkerCell();
  vec4 s = texelFetch(uState, cell, 0);
  int last = int(s.z);
  uint w = walkerId(cell);
  int k = 0;
  for (int t = 0; t < 50; t++) {
    k = int(random01(w, uint(uStep), uint(t)) * float(uTargetCount));
    if (last < 0 || last >= uCorners || k >= uCorners || uRule == 0) break;
    if (uRule == 1 && k != last) break;
    if (uRule == 2 && k != (last + 1) % uCorners && k != (last + uCorners - 1) % uCorners) break;
  }
  vec2 target = vec2(uTargets[2 * k], uTargets[2 * k + 1]);
  fragColor = vec4(s.xy + (target - s.xy) * uRatio, float(k), 0.0);
}
