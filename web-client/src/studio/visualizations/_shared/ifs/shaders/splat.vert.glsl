// Adds one walker's point to the counts: a one-pixel point at the walker's pixel, with additive blending into a 32-bit
// float target, so each point adds exactly 1 (contracts/fractals-webgl2.md §2). Instance i is walker i. A point outside
// the counts falls outside the viewport and is dropped, as the processor path drops it.
// Before this file: `const int WALKER_COLUMNS = …;` (ifsGpu.js).

in float aOne;          // not read: ifsGpu.js keeps a one-vertex array enabled here, since WebGL 2.0.0 refused a draw with none
uniform sampler2D uState;
uniform vec4 uMap;      // pixel column = floor(x·uMap.x + uMap.y); pixel row, from the top, = floor(y·uMap.z + uMap.w)
uniform vec2 uSize;     // the counts' size, in pixels

void main() {
  int id = gl_InstanceID;
  vec2 p = texelFetch(uState, ivec2(id % WALKER_COLUMNS, id / WALKER_COLUMNS), 0).xy;
  vec2 px = floor(vec2(p.x * uMap.x + uMap.y, p.y * uMap.z + uMap.w));
  // The pictures count rows from the top; row 0 of a GL target is the bottom.
  gl_Position = vec4((px.x + 0.5) / uSize.x * 2.0 - 1.0, 1.0 - (px.y + 0.5) / uSize.y * 2.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}
