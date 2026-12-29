// One step of finding the largest count: each output pixel is the largest of a 2 × 2 block of the source (a block at
// the source's edge repeats its last row or column). Repeated until one pixel is left.
uniform sampler2D uSrc;
uniform vec2 uSrcSize;   // pixels
out vec4 fragColor;

void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 2;
  ivec2 last = ivec2(uSrcSize) - 1;
  float m = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) m = max(m, texelFetch(uSrc, min(base + ivec2(i, j), last), 0).r);
  }
  fragColor = vec4(m, 0.0, 0.0, 1.0);
}
