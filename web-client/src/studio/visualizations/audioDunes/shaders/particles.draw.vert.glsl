// Pass 5 (BP §5.2): one point per particle. It rests just over the terrain and hops with its own range of the
// voice (grainHop); it is projected, and dropped (moved outside the clip volume) when it is off screen or more
// than HIDE_TOLERANCE_PX below the horizon at its column and depth step: one texture read hides the dust behind a
// nearer dune. It is shaded (diffuse, sheen, fog, a fade-in/out envelope, and a left-to-right ramp that follows the
// voice's spectrum: 20 Hz on the left to 11 kHz on the right) and given a sprite kind. The same code, run once more
// with transform feedback, records vDebug for the GPU tests (renderer.readParticles).
in vec4 aState;   // x, z, age, life
in float aSeed;
uniform highp sampler2D uOcc;
uniform highp sampler2D uSpec;   // the band envelopes (red), 32 × 1
uniform float uPointMax;         // ALIASED_POINT_SIZE_RANGE's upper end
out vec4 vColor;                 // premultiplied
flat out float vKind;
out float vRadius;
out float vSize;
out vec4 vDebug;                 // screen x, screen y (from the top), depth step, drawn (1) or hidden (0)

void main() {
  float x = aState.x;
  float z = max(aState.y, 1e-3);
  float age = aState.z;
  float life = aState.w;
  float r = aSeed;
  uint key = floatBitsToUint(aSeed);
  vec3 hs = terrain(vec2(x, z));
  bool big = isBassGrain(gl_VertexID);
  vec3 group = grainGroup(z, r, big);
  vec2 sp = toScreen(x, restHeight(hs.x, r) + grainHop(group, r, age), z);
  float sx = sp.x;
  float sy = sp.y;
  int k = clamp(int(floor(depthStep(z))), 0, STEPS - 1);
  int col = int(floor(sx / float(CELL)));
  bool drawn = life > 0.0 && aState.y > 0.0 && sx >= 0.0 && sx < uView.x && sy >= 0.0 && sy < uView.y && col < int(uDelta.z);
  if (drawn) drawn = sy <= decodeY(texelFetch(uOcc, ivec2(col, k), 0).rg) + HIDE_TOLERANCE_PX;
  vDebug = vec4(sx, sy, float(k), drawn ? 1.0 : 0.0);

  // Shading.
  float sheen;
  float diffuse = light(hs, sheen);
  float fog = FOG_MAX * (1.0 - exp(-z / FOG_DISTANCE));
  float envelope = clamp(age / FADE_S, 0.0, 1.0) * clamp((life - age) / FADE_S, 0.0, 1.0);
  float u = clamp(sx / uView.x, 0.0, 1.0);
  // band = 32·log(f/20)/log(top/20) for f = 20·(top/20)^u, which is 32·u.
  float spec = texelFetch(uSpec, ivec2(clamp(int(float(BANDS) * u), 0, BANDS - 1), 0), 0).r;
  float ramp = (RAMP_LEFT + (1.0 - RAMP_LEFT) * u) * (1.0 + spec);
  bool glint = rand01(key, 0u, 1u) < GLINT_FRACTION;
  float gain = glint ? GLINT_GAIN * (1.0 + 2.0 * uAudio.z) : 1.0;
  gain *= 1.0 + dot(group * uAudio.xyz, HOP_GLOW);   // a grain brightens a little while its sound moves it
  vec3 dust = palette(PAL_DUST);
  vec3 col3 = dust * (DUST_DIFFUSE_FLOOR + (1.0 - DUST_DIFFUSE_FLOOR) * diffuse + sheen * SHEEN_GAIN);
  col3 = mix(col3, palette(PAL_HAZE), fog);
  float a = clamp(DUST_ALPHA * envelope * ramp * gain * (1.0 - DUST_FOG_FADE * fog), 0.0, 1.0);
  vColor = vec4(col3 * a, a);

  // Sprite kind (BP §5.2): dots far away, discs nearer; glints glow, or are bokeh near the camera.
  float radius = max((glint ? GLINT_SIZE : big ? BASS_SIZE * DUST_SIZE : DUST_SIZE) * uView.z / z, DUST_MIN_RADIUS * uCam.w);   // world size → px
  float kind = glint ? (z > GLINT_NEAR ? 2.0 : 3.0) : (radius < DOT_MAX_RADIUS * uCam.w ? 0.0 : 1.0);
  float size = kind == 0.0 ? 2.0 : 2.0 * ceil(radius + 1.0);
  vKind = kind;
  vRadius = radius;
  vSize = min(size, uPointMax);
  gl_PointSize = vSize;
  gl_Position = drawn ? vec4(sx / uView.x * 2.0 - 1.0, 1.0 - sy / uView.y * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
