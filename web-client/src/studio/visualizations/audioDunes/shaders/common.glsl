// Shared by every dunes program (BP §3.1; specs/006-sync-audio-visual/contracts/audio-dunes-module.md §3, §5).
// renderer.js puts it after the constants from config.js (glslConstants) and before the stage itself; the toolkit
// adds the #version line and the precision lines in front of everything.
//
// Screen rows are measured from the top of the canvas, as in BP Figure 2. Depth steps are evenly spaced in
// inverse depth. Positions are relative to the camera: x to the right, z forward (the flight runs along +z).

layout(std140) uniform Frame {
  vec4 uPhase;   // the phase of each of the four waves at the camera, reduced to [0, 2π) on the CPU
  vec4 uView;    // viewport width, height, focal length (px), horizon row (px from the top)
  vec4 uCam;     // principal point x, camera height, tan(half the field of view), device-pixel ratio
  vec4 uAnim;    // unused, reduced-motion flag, first useful depth step, step time (s)
  vec4 uDelta;   // camera travel dX and dZ this step, SURF width, SURF height
  vec4 uCanvas;  // drawing-buffer width and height
  uvec4 uInts;   // step counter, seed
  vec4 uAudio;   // the voice: bass, middle, treble (0–1 each), unused
};

uniform sampler2D uPalette;   // the chosen palette, 256 × 1, linear

/** The palette at t, clamped to [0, 1]. Sound never changes the colours. */
vec3 palette(float t) {
  float u = clamp(t, 0.0, 1.0);
  return texture(uPalette, vec2((0.5 + u * 255.0) / 256.0, 0.5)).rgb;   // texel centres: u = 0 and 1 hit the ends
}

/**
 * The terrain at the camera-relative point p = (x, z): height, dh/dx and dh/dz, from one vec4 sin and one vec4 cos
 * (four waves at once; BP §4). Sound never changes it.
 */
vec3 terrain(vec2 p) {
  vec4 a = uPhase + W_KX * p.x + W_KZ * p.y;
  vec4 c = cos(a);
  return vec3(dot(W_AMP, sin(a)), dot(W_AMP * W_KX, c), dot(W_AMP * W_KZ, c));
}

/** Soft diffuse light from the slopes, and a crest sheen with exponent SHEEN_POWER (BP §4). */
float light(vec3 hs, out float sheen) {
  vec3 n = normalize(vec3(-hs.y, 1.0, -hs.z));
  float d = dot(n, LIGHT);
  vec3 h = normalize(LIGHT + VIEW_DIR);
  sheen = pow(max(dot(n, h), 0.0), SHEEN_POWER);
  return clamp((d + DIFFUSE_WRAP) / (1.0 + DIFFUSE_WRAP), 0.0, 1.0);
}

/** A PCG hash (one round of the PCG random number generator). */
uint pcg(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

/** A random number in [0, 1) from three keys (particle index, step counter, seed). No random data is uploaded. */
float rand01(uint a, uint b, uint c) {
  return float(pcg(a ^ pcg(b ^ pcg(c))) >> 8u) / 16777216.0;
}

/** One grain in BASS_EVERY follows the bass. The index picks it, so it stays one wherever it is. */
bool isBassGrain(int index) {
  return index % BASS_EVERY == 0;
}

/** A grain's height at rest, just over the sand. Sound never changes it. */
float restHeight(float sand, float seed) {
  return sand + REST_LIFT * (LIFT_BASE + LIFT_RANGE * seed);
}

/**
 * How much a grain follows the bass, the middle sounds and the treble (specs/007 FR-016). The bass moves the bass
 * grains alone; the other grains follow the middle sounds or the treble by their distance.
 */
vec3 grainGroup(float z, float seed, bool bassGrain) {
  float pick = rand01(floatBitsToUint(seed), 0u, 2u);
  float far = smoothstep(MID_END - 0.5 * GROUP_BLEND, MID_END + 0.5 * GROUP_BLEND, z);
  float mid = smoothstep(NEAR_END - 0.5 * GROUP_BLEND, NEAR_END + 0.5 * GROUP_BLEND, z) * (1.0 - far);
  return bassGrain ? vec3(1.0, 0.0, 0.0) : vec3(0.0, pick < MID_SHARE ? mid : 0.0, pick < TREBLE_SHARE ? far : 0.0);
}

/**
 * How far a grain has hopped above its resting height (specs/007 FR-018). Every grain hops to its own height and, by
 * its seed and age, at its own moment. reference.js has the same function for the tests.
 */
float grainHop(vec3 group, float seed, float age) {
  uint key = floatBitsToUint(seed);
  vec3 p = fract(HOP_RATE * age + rand01(key, 0u, 3u));
  float height = 0.4 + 0.6 * rand01(key, 0u, 4u);
  return height * dot(group * uAudio.xyz * HOP_HEIGHT, 4.0 * p * (1.0 - p));
}

/** The screen position (px from the left, px from the top) of the camera-relative point (x, y, z). */
vec2 toScreen(float x, float y, float z) {
  return vec2(uCam.x + x * uView.z / z, uView.w - (y - uCam.y) * uView.z / z);
}

/** The depth of step k: z_k = 1 / (1/Z_NEAR + (1/Z_FAR − 1/Z_NEAR)·k/(STEPS − 1)). */
float stepDepth(int k) {
  return 1.0 / (1.0 / Z_NEAR + (1.0 / Z_FAR - 1.0 / Z_NEAR) * float(k) / float(STEPS - 1));
}

/** The fractional depth step of depth z (the inverse of stepDepth). */
float depthStep(float z) {
  return (1.0 / z - 1.0 / Z_NEAR) / (1.0 / Z_FAR - 1.0 / Z_NEAR) * float(STEPS - 1);
}

/** A screen row as 16-bit fixed point in two 8-bit channels: (px + ROW_OFFSET)·ROW_SCALE (BP §7). */
vec2 encodeY(float px) {
  float v = clamp(floor((px + ROW_OFFSET) * ROW_SCALE + 0.5), 0.0, 65535.0);
  float hi = floor(v / 256.0);
  return vec2(hi, v - hi * 256.0) / 255.0;
}

/** The row stored by encodeY, read with texelFetch from an RGBA8 texture. */
float decodeY(vec2 rg) {
  vec2 b = floor(rg * 255.0 + 0.5);
  return (b.x * 256.0 + b.y) / ROW_SCALE - ROW_OFFSET;
}
