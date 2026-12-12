// The GLSL engine's three fragment shaders (specs/006-sync-audio-visual/contracts/audio-analysis.md § Passes,
// research R20). GLSL ES 3.00 bodies: the toolkit adds `#version 300 es` and the precision lines (`glsl: 300`).
// One output value per fragment, one row per analysis window, so a dispatch of `rows` windows draws a
// `width × rows` viewport. The window and the twiddle factors come from tables computed in double precision on
// the CPU (fftCpu.js) and rounded to float32 once: no shader calls sin or cos.
//
// Together they are a radix-2 Stockham FFT of N = 1024 in natural order: pass 1 (p = 1) reads the windowed
// samples, passes 2–10 (p = 2, 4, …, 512) combine pairs of half-size transforms, and after pass 10 the complex
// texture holds X[0…1023] of each row in order. Pass 11 writes the raw magnitudes of bins 0…512, as fft.c does.

/**
 * Pass 1, the case p = 1 of FFT_STAGE (k = 0, w = 1), reading the windowed samples directly.
 * uSamples: 4 consecutive samples per texel (N/4 × rows); uWin: the window table, 4 values per texel (N/4 × 1).
 */
export const FFT_FIRST = `uniform highp sampler2D uSamples;
uniform highp sampler2D uWin;
uniform int uHalf;             // N/2
out vec4 fragColor;
float s(int n, int row) {
  int t = n >> 2;
  int c = n & 3;
  return texelFetch(uSamples, ivec2(t, row), 0)[c] * texelFetch(uWin, ivec2(t, 0), 0)[c];
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int j = c.x;
  int i = j >> 1;
  float x0 = s(i, c.y);
  float x1 = s(i + uHalf, c.y);
  fragColor = vec4((j & 1) == 0 ? x0 + x1 : x0 - x1, 0.0, 0.0, 0.0);
}
`;

/** Passes 2–10: exactly the code of the contract (one output value per fragment). */
export const FFT_STAGE = `uniform highp sampler2D uIn;   // complex values in .xy, one row per window
uniform highp sampler2D uTw;   // e^(−2πi·m/N) in .xy, m = 0 … N/2 − 1
uniform int uP;                // 2, 4, …, N/2
uniform int uHalf;             // N/2
out vec4 fragColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int j = c.x;
  int r = j & (2 * uP - 1);
  int k = r & (uP - 1);
  int i = ((j >> 1) & ~(uP - 1)) + k;                               // ⌊j / 2p⌋·p + k
  vec2 x0 = texelFetch(uIn, ivec2(i, c.y), 0).xy;
  vec2 x1 = texelFetch(uIn, ivec2(i + uHalf, c.y), 0).xy;
  vec2 w  = texelFetch(uTw, ivec2(k * (uHalf / uP), 0), 0).xy;      // e^(−2πi·k/2p)
  vec2 t  = vec2(w.x * x1.x - w.y * x1.y, w.x * x1.y + w.y * x1.x);
  fragColor = vec4(r < uP ? x0 + t : x0 - t, 0.0, 0.0);
}
`;

/**
 * Pass 11: texel q of a row holds the raw magnitudes of bins 4q … 4q+3, |X| = sqrt(re² + im²). Bins past N/2
 * (513, 514 and 515 for N = 1024) are 0. uHalf (N/2) is the last bin.
 */
export const FFT_MAGNITUDE = `uniform highp sampler2D uIn;
uniform int uHalf;             // N/2: the last bin
out vec4 fragColor;
float mag(int k, int row) {
  if (k > uHalf) return 0.0;
  vec2 x = texelFetch(uIn, ivec2(k, row), 0).xy;
  return sqrt(x.x * x.x + x.y * x.y);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int k = c.x * 4;
  fragColor = vec4(mag(k, c.y), mag(k + 1, c.y), mag(k + 2, c.y), mag(k + 3, c.y));
}
`;
