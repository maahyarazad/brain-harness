// Random numbers for the walkers of an iterated function system (contracts/fractals-webgl2.md §2). No state is kept:
// each number is a hash of the studio seed, the walker, the step and which draw of that step it is, so a seed gives the
// same picture every time, on every device. The hash is Chris Wellons' "lowbias32".
// Before this file: `const int WALKER_COLUMNS = …;` (ifsGpu.js).

uniform int uSeed;   // from the studio seed (ctx.rng), 0 .. 2^31 − 1

uint hash(uint x) {
  x ^= x >> 16;
  x *= 0x7feb352dU;
  x ^= x >> 15;
  x *= 0x846ca68bU;
  x ^= x >> 16;
  return x;
}

/** A number in [0, 1), with 24 random bits, for walker w at step s, draw d. */
float random01(uint w, uint s, uint d) {
  return float(hash(hash(hash(uint(uSeed) ^ w) ^ s) ^ d) >> 8) * (1.0 / 16777216.0);
}

/** This fragment's walker: its cell in the state texture, and its number. */
ivec2 walkerCell() {
  return ivec2(gl_FragCoord.xy);
}
uint walkerId(ivec2 cell) {
  return uint(cell.y * WALKER_COLUMNS + cell.x);
}
