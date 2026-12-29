// The stroke of one L-system segment, with round ends: the coverage of each pixel comes from its distance to the
// segment, rising across one pixel at the edge, and for a line thinner than a pixel topping out at the line's width, as
// a 2D canvas does (_shared/gpu/shapes.js works the same way).

uniform float uHalf;   // half the line width, in pixels
in vec2 vLocal;
in float vLength;
flat in vec3 vColor;
out vec4 fragColor;

void main() {
  float x = vLocal.x;
  float y = abs(vLocal.y);
  float ax = x < 0.0 ? -x : (x > vLength ? x - vLength : 0.0);
  float dist = sqrt(ax * ax + y * y) - uHalf;   // negative inside the stroke
  float coverage = clamp(0.5 - dist, 0.0, min(1.0, 2.0 * uHalf));
  if (coverage <= 0.0) discard;
  fragColor = vec4(vColor, coverage);
}
