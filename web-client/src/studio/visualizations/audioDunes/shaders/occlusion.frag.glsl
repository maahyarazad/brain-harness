// Pass 2 (BP §4): texel (c, k) of OCC is the running minimum of S(c, j) for j from the first useful step to k:
// the highest row that anything at or in front of step k reaches, so whatever lies below it is hidden. Steps
// before the first useful one can never be seen, and hold ROW_MAX ("below everything").
uniform highp sampler2D uS;
in vec2 vUv;
out vec4 fragColor;

void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  float m = ROW_MAX;
  for (int j = int(uAnim.z); j <= t.y; j++) m = min(m, decodeY(texelFetch(uS, ivec2(t.x, j), 0).rg));
  fragColor = vec4(encodeY(m), 0.0, 1.0);
}
