// The band envelope pass (new, research R26), BANDS × 1: each band follows the newest voiced frame's level
// (zeros while quiet), rising within SPEC_RISE_S and falling within SPEC_FALL_S. Pass 5 reads it for the
// left-to-right ramp.
uniform sampler2D uSpecIn;   // the target levels (red), uploaded each step
uniform sampler2D uSpecPrev; // the envelopes so far
in vec2 vUv;
out vec4 fragColor;

void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  float target = texelFetch(uSpecIn, t, 0).r;
  float env = texelFetch(uSpecPrev, t, 0).r;
  float tau = target > env ? SPEC_RISE_S : SPEC_FALL_S;
  env += (target - env) * (1.0 - exp(-uAnim.w / tau));
  fragColor = vec4(env, 0.0, 0.0, 1.0);
}
