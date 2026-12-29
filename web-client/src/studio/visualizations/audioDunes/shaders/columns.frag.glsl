// Pass 1 (BP §4): texel (c, k) of S is the screen row where depth step k of screen column c lands,
// S(c, k) = horizonRow − (height(x_c, z_k) − cameraY)·f / z_k. Independent per texel.
in vec2 vUv;
out vec4 fragColor;

void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  float z = stepDepth(t.y);
  float x = (float(t.x) + 0.5) * float(CELL);      // the column's centre on the canvas
  float xc = (x - uCam.x) * z / uView.z;            // where that column meets depth z, relative to the camera
  float h = terrain(vec2(xc, z)).x;
  float row = uView.w - (h - uCam.y) * uView.z / z;
  fragColor = vec4(encodeY(row), 0.0, 1.0);
}
