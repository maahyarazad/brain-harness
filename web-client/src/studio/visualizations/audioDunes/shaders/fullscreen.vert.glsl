// One oversized triangle from gl_VertexID, with no vertex buffer (BP §3.1). Passes 1–3, 7, 8 and the spectrum pass.
out vec2 vUv;

void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));   // (0, 0), (2, 0), (0, 2)
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
