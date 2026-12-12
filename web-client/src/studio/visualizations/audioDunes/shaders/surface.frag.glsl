// Pass 3 (BP §4): SURF texel (c, i) covers canvas rows i·CELL … (i + 1)·CELL from the top (SURF is stored top
// down: texel row 0 is the top of the picture). It shows depth step k*, the first k with OCC(c, k) ≤ y, found by a
// binary search of SEARCH_PROBES probes (OCC never increases with k). With no such step it is sky (alpha 0).
// Otherwise the terrain and the light are recomputed at k*, and fog toward the haze colour is blended in by depth.
uniform highp sampler2D uOcc;
in vec2 vUv;
out vec4 fragColor;

float occ(int c, int k) {
  return decodeY(texelFetch(uOcc, ivec2(c, k), 0).rg);
}

void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  int c = t.x;
  float y = (float(t.y) + 0.5) * float(CELL);
  int lo = int(uAnim.z);
  int hi = STEPS - 1;
  if (lo > hi || occ(c, hi) > y) {
    fragColor = vec4(0.0);
    return;
  }
  for (int i = 0; i < SEARCH_PROBES; i++) {
    if (lo < hi) {
      int mid = (lo + hi) >> 1;
      if (occ(c, mid) <= y) hi = mid;
      else lo = mid + 1;
    }
  }
  float z = stepDepth(hi);
  float x = (float(c) + 0.5) * float(CELL);
  vec3 hs = terrain(vec2((x - uCam.x) * z / uView.z, z));
  float sheen;
  float diffuse = light(hs, sheen);
  vec3 lit = palette(PAL_LIT);
  vec3 col = mix(palette(PAL_SHADOW), lit, diffuse) + lit * sheen * SHEEN_GAIN;
  float fog = FOG_MAX * (1.0 - exp(-z / FOG_DISTANCE));
  fragColor = vec4(mix(col, palette(PAL_HAZE), fog), 1.0);
}
