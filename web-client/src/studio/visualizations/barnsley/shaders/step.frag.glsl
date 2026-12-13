// One step of every walker of the Barnsley fern (contracts/fractals-webgl2.md §2): pick one of the four affine maps by
// its weight and apply it, x' = a·x + b·y + e, y' = c·x + d·y + f. kernel.js fernPoints does the same for the processor
// path's one walker. Before this file: WALKER_COLUMNS and hash.glsl (ifsGpu.js).

uniform sampler2D uState;   // x, y, the last map, 0
uniform float uMaps[24];    // a, b, c, d, e, f of each map (kernel.js MAPS)
uniform vec3 uCum;          // the weights added up, after maps 1, 2 and 3 (normalized: after map 4 it is 1)
uniform int uStep;          // which step this is, for the random numbers
out vec4 fragColor;

void main() {
  ivec2 cell = walkerCell();
  vec4 s = texelFetch(uState, cell, 0);
  float r = random01(walkerId(cell), uint(uStep), 0u);
  int k = r < uCum.x ? 0 : (r < uCum.y ? 1 : (r < uCum.z ? 2 : 3));
  int i = 6 * k;
  vec2 p = vec2(uMaps[i] * s.x + uMaps[i + 1] * s.y + uMaps[i + 4], uMaps[i + 2] * s.x + uMaps[i + 3] * s.y + uMaps[i + 5]);
  fragColor = vec4(p, float(k), 0.0);
}
