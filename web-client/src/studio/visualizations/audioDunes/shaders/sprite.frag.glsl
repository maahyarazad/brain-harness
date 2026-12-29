// Passes 5 and 6 (BP §5.2): the four sprite kinds, premultiplied, added into the transparent layer.
//   0: a single dot spread over the four nearest pixels (a bilinear splat), weighted by its area π·r², so a grain
//      does not jump in brightness when it grows into a disc
//   1: an anti-aliased disc
//   2: a glow, a radial gradient with a bright core
//   3: bokeh, a soft disc with a faint rim
in vec4 vColor;
flat in float vKind;
in float vRadius;
in float vSize;
out vec4 fragColor;

void main() {
  vec2 d = (gl_PointCoord - 0.5) * vSize;   // px from the point's centre
  float dist = length(d);
  float r = max(vRadius, 1e-3);
  float w;
  if (vKind < 0.5) {
    w = max(0.0, 1.0 - abs(d.x)) * max(0.0, 1.0 - abs(d.y)) * 3.14159265 * r * r;
  } else if (vKind < 1.5) {
    w = clamp(r + 0.5 - dist, 0.0, 1.0);
  } else if (vKind < 2.5) {
    float q = dist / r;
    w = GLOW_CORE * exp(-q * q * GLOW_FALLOFF) + (1.0 - GLOW_CORE) * clamp(1.0 - q, 0.0, 1.0);
  } else {
    float q = dist / r;
    float disc = clamp((1.0 - q) * r, 0.0, 1.0);   // a soft edge about one pixel wide
    w = disc * (BOKEH_FILL + (1.0 - BOKEH_FILL) * smoothstep(BOKEH_RIM, 1.0, q));
  }
  if (w <= 0.0) discard;
  fragColor = vColor * w;
}
