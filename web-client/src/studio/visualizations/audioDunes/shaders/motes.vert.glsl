// Pass 6 (BP §5.3): the floating dust grains, simulated and projected on the CPU (motes.js), with the same
// hide-or-draw test against the horizon as pass 5.
in vec4 aMote;   // screen x, screen y (from the top), radius (px), alpha
in vec2 aKind;   // sprite kind (2 or 3), depth step
uniform highp sampler2D uOcc;
uniform float uPointMax;
out vec4 vColor;
flat out float vKind;
out float vRadius;
out float vSize;

void main() {
  float sx = aMote.x;
  float sy = aMote.y;
  int k = clamp(int(aKind.y), 0, STEPS - 1);
  int col = int(floor(sx / float(CELL)));
  bool drawn = aMote.w > 0.0 && sx >= 0.0 && sx < uView.x && sy >= 0.0 && sy < uView.y && col < int(uDelta.z);
  if (drawn) drawn = sy <= decodeY(texelFetch(uOcc, ivec2(col, k), 0).rg) + HIDE_TOLERANCE_PX;
  vec3 c = palette(PAL_DUST);
  vColor = vec4(c * aMote.w, aMote.w);
  vKind = aKind.x;
  vRadius = aMote.z;
  vSize = min(2.0 * ceil(aMote.z + 1.0), uPointMax);
  gl_PointSize = vSize;
  gl_Position = drawn ? vec4(sx / uView.x * 2.0 - 1.0, 1.0 - sy / uView.y * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
