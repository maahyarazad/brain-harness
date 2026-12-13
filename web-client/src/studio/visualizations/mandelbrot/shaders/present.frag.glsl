// The best finished picture, scaled and shifted onto the current view, in one draw (escapeView.js; contracts/
// fractals-webgl2.md §1): what the processor path does with drawImage(picture, 0, 0, w, h, left, top, w·s, h·s),
// bilinear filtering included. Canvas pixels the picture does not cover are the background.
uniform sampler2D uPicture;   // the picture (linear filtering); its row 0 at the top
uniform vec2 uSize;           // its size in samples
uniform vec2 uOrigin;         // where the canvas's top-left corner falls in the picture, in samples
uniform float uStep;          // samples per canvas pixel
uniform float uCanvasHeight;  // canvas rows, to count rows from the top as the picture does
uniform vec3 uBackground;
out vec4 fragColor;

void main() {
  vec2 p = uOrigin + vec2(gl_FragCoord.x, uCanvasHeight - gl_FragCoord.y) * uStep;
  if (p.x < 0.0 || p.y < 0.0 || p.x > uSize.x || p.y > uSize.y) {
    fragColor = vec4(uBackground, 1.0);
    return;
  }
  fragColor = vec4(texture(uPicture, vec2(p.x / uSize.x, 1.0 - p.y / uSize.y)).rgb, 1.0);
}
