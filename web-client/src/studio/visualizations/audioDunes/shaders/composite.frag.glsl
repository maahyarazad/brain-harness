// Pass 7 (BP §6): the terrain is blurred and written under the particles already in the layer, by the blend state
// alone ("under": result = terrain × (1 − particles.a) + particles). The 3 × 3 kernel with taps BLUR_OFFSET canvas
// pixels apart stands in for a CSS blur, and the BLUR_SCALE scale of the coordinates (about the centre) for a CSS
// scale that hid the blurred edges. SURF is stored top down, one texel per CELL × CELL canvas pixels.
uniform sampler2D uSurf;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 surfPx = float(CELL) * uDelta.zw;                                  // SURF's size in canvas pixels
  vec2 uv = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / surfPx;    // this pixel in SURF coordinates
  uv = 0.5 + (uv - 0.5) * BLUR_SCALE;
  vec2 tap = BLUR_OFFSET / surfPx;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 3; i++) {
    for (int j = 0; j < 3; j++) {
      // SURF is premultiplied as stored (terrain opaque, sky all zero), so the linear filter and the blur mix it
      // correctly and the sky lends no colour; multiplying by alpha again would darken the crest lines.
      sum += BLUR_KERNEL[i] * BLUR_KERNEL[j] * texture(uSurf, uv + vec2(float(i - 1), float(j - 1)) * tap);
    }
  }
  fragColor = sum;
}
