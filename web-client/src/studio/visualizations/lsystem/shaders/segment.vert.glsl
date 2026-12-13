// One turtle segment of the L-system as a quad a little bigger than its stroke (WebGL lines are one pixel wide, so a
// thick line is a quad). The fragment shader works out how much of each pixel the stroke covers, with round ends, as the
// 2D canvas strokes it with lineCap "round" (contracts/fractals-webgl2.md §3).
//
// The ends come in turtle steps and are placed with the scale and offset the processor path uses (fitSegments); the
// color is the palette color of the segment's run (bucket), as the processor path strokes the runs one by one.
// Before this file: `const int BUCKETS = …;` (gpu.js).

in float aCorner;            // 0..5: the two triangles of the quad
in vec4 aSegment;            // x0, y0, x1, y1 in turtle steps
uniform vec2 uCanvas;        // the target's size in pixels
uniform vec2 uOffset;        // pixels: where the turtle's origin goes (y down, from the top)
uniform float uScale;        // pixels per turtle step
uniform float uHalf;         // half the line width, in pixels
uniform int uFirst;          // the index of this draw's first segment: gl_InstanceID counts from 0 in every draw
uniform int uPer;            // segments per run
uniform float uShade[BUCKETS]; // the palette index of each run
uniform sampler2D uPalette;  // 256 × 1
out vec2 vLocal;             // pixels along the segment from its start, and across it
out float vLength;           // the segment's length in pixels
flat out vec3 vColor;

void main() {
  vec2 a = uOffset + aSegment.xy * uScale;
  vec2 b = uOffset + aSegment.zw * uScale;
  vec2 d = b - a;
  float len = length(d);
  vec2 dir = len > 0.0 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float pad = uHalf + 1.0;   // room for the round end and the soft edge
  // corner 0..5 → (u, v) in {0, 1}: 0 1 2 and 3 4 5 are the two triangles
  float u = (aCorner == 1.0 || aCorner == 4.0 || aCorner == 5.0) ? 1.0 : 0.0;
  float v = (aCorner == 2.0 || aCorner == 3.0 || aCorner == 5.0) ? 1.0 : 0.0;
  float along = mix(-pad, len + pad, u);
  float across = mix(-pad, pad, v);
  vec2 px = a + dir * along + nrm * across;
  vLocal = vec2(along, across);
  vLength = len;
  int run = min((uFirst + gl_InstanceID) / uPer, BUCKETS - 1);
  vColor = texelFetch(uPalette, ivec2(int(uShade[run]), 0), 0).rgb;
  gl_Position = vec4(px.x / uCanvas.x * 2.0 - 1.0, 1.0 - px.y / uCanvas.y * 2.0, 0.0, 1.0);
}
