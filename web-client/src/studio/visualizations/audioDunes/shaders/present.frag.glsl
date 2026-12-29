// Pass 8 (new, research R26): what the blueprint left to CSS. The sky runs from the palette's top colour at the
// top of the picture to its horizon colour at the horizon row, and stays at that colour below it; the layer
// (particles over terrain, premultiplied) goes over it; then a vignette darkens the corners. Opaque.
uniform sampler2D uLayer;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec4 layer = texelFetch(uLayer, ivec2(gl_FragCoord.xy), 0);
  float row = uCanvas.y - gl_FragCoord.y;   // from the top
  vec3 sky = mix(palette(PAL_SKY_TOP), palette(PAL_SKY_HORIZON), clamp(row / max(uView.w, 1.0), 0.0, 1.0));
  vec3 col = layer.rgb + sky * (1.0 - layer.a);
  float aspect = uCanvas.x / uCanvas.y;
  vec2 q = (gl_FragCoord.xy / uCanvas.xy - 0.5) * vec2(aspect, 1.0);
  float r = length(q) / length(vec2(0.5 * aspect, 0.5));   // 0 at the centre, 1 in the corners
  col *= 1.0 - VIGNETTE_STRENGTH * smoothstep(VIGNETTE_INNER, 1.0, r);
  fragColor = vec4(col, 1.0);
}
