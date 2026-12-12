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
  vec4 uAnim;    // dust lift (0–1), reduced-motion flag, first useful depth step, step time (s)
  vec4 uDelta;   // camera travel dX and dZ this step, SURF width, SURF height
  vec4 uCanvas;  // drawing-buffer width and height
  uvec4 uInts;   // step counter, seed
  vec4 uAudio;   // burst (0–1), sparkle (0–1), swell (1–1.25), tint (0–1)
};

uniform sampler2D uPalette;   // the chosen palette, 256 × 1, linear

/** The palette at t, shifted by the tint (how bright the voice is) and clamped to [0, 1]. */
vec3 palette(float t) {
  float u = clamp(t + (uAudio.w - 0.5) * TINT_SHIFT, 0.0, 1.0);
  return texture(uPalette, vec2((0.5 + u * 255.0) / 256.0, 0.5)).rgb;   // texel centres: u = 0 and 1 hit the ends
}

/**
 * The terrain at the camera-relative point p = (x, z): height, dh/dx and dh/dz, from one vec4 sin and one vec4 cos
 * (four waves at once; BP §4). The amplitudes swell with low voices.
 */
vec3 terrain(vec2 p) {
  vec4 a = uPhase + W_KX * p.x + W_KZ * p.y;
  vec4 amp = W_AMP * uAudio.z;
  vec4 c = cos(a);
  return vec3(dot(amp, sin(a)), dot(amp * W_KX, c), dot(amp * W_KZ, c));
}

/** Soft diffuse light from the slopes, and a crest sheen with exponent SHEEN_POWER (BP §4). */
float light(vec3 hs, out float sheen) {
  vec3 n = normalize(vec3(-hs.y, 1.0, -hs.z));
  float d = dot(n, LIGHT);
  vec3 h = normalize(LIGHT + VIEW_DIR);
  sheen = pow(max(dot(n, h), 0.0), SHEEN_POWER);
  return clamp((d + DIFFUSE_WRAP) / (1.0 + DIFFUSE_WRAP), 0.0, 1.0);
}

/**
 * A grain's height: on the sand, raised by the dust lift (its share of LIFT_RANGE set by its seed) and, near the
 * camera, by a syllable's burst (BP §5.1). Passes 4 and 5 both use it, so they agree on where a grain is.
 */
float grainHeight(float sand, float z, float seed) {
  return sand + uAnim.x * (LIFT_BASE + LIFT_RANGE * seed) + uAudio.x * BURST_HEIGHT * exp(-z / BURST_DEPTH);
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
