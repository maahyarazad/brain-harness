// The counts as a picture, with the processor path's formula (_shared/draw.js plotAccumulator): a pixel nobody visited
// is the background; otherwise t = (log(1 + count) / log(1 + largest count))^gamma picks palette entry round(64 + 191·t),
// so even one visit is clearly brighter than the background. Drawn with the viewport on the box the counts fill.
uniform sampler2D uCounts;
uniform sampler2D uMax;       // 1 × 1: the largest count
uniform sampler2D uPalette;   // 256 × 1
uniform vec2 uOrigin;         // the box's bottom-left corner in the target, in pixels
uniform float uGamma;
uniform vec3 uBackground;
out vec4 fragColor;

void main() {
  float c = texelFetch(uCounts, ivec2(gl_FragCoord.xy - uOrigin), 0).r;
  if (c <= 0.0) {
    fragColor = vec4(uBackground, 1.0);
    return;
  }
  float top = max(1.0, texelFetch(uMax, ivec2(0), 0).r);
  float t = pow(log(1.0 + c) / log(1.0 + top), uGamma);
  int k = int(floor(64.0 + t * 191.0 + 0.5));
  fragColor = vec4(texelFetch(uPalette, ivec2(k, 0), 0).rgb, 1.0);
}
