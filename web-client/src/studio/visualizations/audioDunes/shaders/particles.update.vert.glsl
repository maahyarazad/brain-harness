// Pass 4 (BP §5.1): moves every particle, writing the next state with transform feedback (rasterizer discarded).
// A particle is five floats: x and z relative to the camera, age, lifetime, and a random seed. The world stands
// still and the camera moves, so each particle shifts by the camera's travel. An expired particle restarts at
// age 0 and fades in; one that left the view restarts at RESPAWN_OUT_OF_VIEW_LIFE of its life, so it appears at
// full brightness. "Left the view" is: too near (below the bottom edge, which the flight never brings it back
// above), too far, or outside the view cone. A state of zeros (a new buffer) restarts at a random age, so the dust
// does not all fade in at once. New positions are drawn evenly in inverse depth between the first useful depth step
// (nearer, no sand can show) and Z_FAR, so dots spread evenly down the screen, with randomness from a PCG hash of
// (particle index, step counter, seed). A bass grain tries BASS_TRIES places and takes the closest one in view, so the
// bass always has its grains in the closest sand the picture shows. Sound decides nothing here: only pass 5 uses it.
in vec4 aState;   // x, z, age, life
in float aSeed;
out vec4 vState;
out float vSeed;

void main() {
  vec4 s = aState;
  float seed = aSeed;
  bool fresh = s.w <= 0.0;
  s.x -= uDelta.x;
  s.y -= uDelta.y;
  s.z += uAnim.w;
  float halfWidth = 0.5 * uView.x / uView.z;   // the view cone's half width per unit of depth
  bool tooNear = s.y < Z_NEAR;
  if (!tooNear) tooNear = toScreen(s.x, restHeight(terrain(s.xy).x, seed), s.y).y > uView.y + 4.0;
  bool outOfView = tooNear || s.y > Z_FAR || abs(s.x) > (halfWidth + VIEW_MARGIN) * s.y;
  bool expired = s.z >= s.w;
  if (fresh || expired || outOfView) {
    uint id = uint(gl_VertexID);
    float r1 = rand01(id, uInts.x, uInts.y);
    float r2 = rand01(id, uInts.x, uInts.y ^ 0x9E3779B9u);
    float r3 = rand01(id, uInts.x, uInts.y ^ 0x85EBCA6Bu);
    float r4 = rand01(id, uInts.x, uInts.y ^ 0xC2B2AE35u);
    float zNear = max(Z_NEAR, stepDepth(min(int(uAnim.z), STEPS - 1)));
    float z = 1.0 / mix(1.0 / zNear, 1.0 / Z_FAR, r1);
    float life = LIFE_MEAN * (0.6 + 0.8 * r3);
    float age = fresh ? r4 * life : expired ? 0.0 : RESPAWN_OUT_OF_VIEW_LIFE * life;
    float x = (2.0 * r2 - 1.0) * halfWidth * z;
    seed = rand01(id, uInts.x, uInts.y ^ 0x27D4EB2Fu);
    if (isBassGrain(gl_VertexID)) {
      float closest = Z_FAR;
      for (int i = 0; i < BASS_TRIES; i++) {
        uint key = uInts.y + 0x9E3779B9u * uint(i + 2);
        float zi = 1.0 / mix(1.0 / zNear, 1.0 / Z_FAR, rand01(id, uInts.x, key));
        float xi = (2.0 * rand01(id, uInts.x, key ^ 0x85EBCA6Bu) - 1.0) * halfWidth * zi;
        if (zi < closest && toScreen(xi, restHeight(terrain(vec2(xi, zi)).x, seed), zi).y <= uView.y) {
          closest = zi;
          x = xi;
          z = zi;
        }
      }
    }
    s = vec4(x, z, age, life);
  }
  vState = s;
  vSeed = seed;
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}
