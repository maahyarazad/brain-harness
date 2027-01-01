// Draws the kaleidoscope (specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md §3): one full-screen pass.
// `setScale` below 1 draws a smaller picture and stretches it over the canvas, for slow devices.
import PICTURE from "./shaders/kaleidoscope.frag.glsl?raw";
import { LOOK_FIELDS } from "./looks.js";

const STRETCH = `in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
void main() { outColor = texture(uTex, vUv); }`;

export function createKaleidoscopeRenderer(gpu, { width, height }) {
  const picture = gpu.program("kaleidoscope:picture", `#define LOOK_SIZE ${LOOK_FIELDS.length}\n${PICTURE}`, { glsl: 300 });
  const stretch = gpu.program("kaleidoscope:stretch", STRETCH, { glsl: 300 });
  let w = width;
  let h = height;
  let scale = 1;
  let small = null;

  function fitSmall() {
    if (scale >= 1) {
      small?.dispose();
      small = null;
      return;
    }
    const sw = Math.max(1, Math.round(w * scale));
    const sh = Math.max(1, Math.round(h * scale));
    if (small) gpu.resize(small, sw, sh);
    else small = gpu.target({ w: sw, h: sh, format: "rgba8", filter: "linear" });
  }

  return {
    /** Compiles both programs now, so a device that cannot run them is found at the start. */
    compile() {
      gpu.useProgram(picture);
      gpu.useProgram(stretch);
    },
    /** The same without holding up the page; a broken program is an error here too. */
    compileAhead: () => Promise.all([gpu.ready(picture), gpu.ready(stretch)]),
    /**
     * @param {object} s what to draw: the shader's uniforms without the "u" (see instance.js), and `lut`, the palette.
     *   `opacity` under 1 draws it over the picture that is there, which is how one look fades into another
     */
    render(s) {
      const opacity = s.opacity ?? 1;
      gpu.draw(
        picture,
        {
          uRes: small ? [small.w, small.h] : [w, h],
          uZoom: s.zoom,
          uAngle: s.angle,
          uSegments: s.segments,
          uClock: s.clock,
          uPhase: s.phase,
          uWarp: s.warp,
          uDetail: s.detail,
          uSaturation: s.saturation,
          uContrast: s.contrast,
          uSparks: s.sparks,
          uShift: s.shift,
          uSamples: s.samples,
          uOpacity: opacity,
          uVoice: s.voice,
          uLook: s.look,
          uPalette: gpu.paletteTexture(s.lut),
        },
        small,
        opacity < 1 ? { blend: "alpha" } : {}
      );
      if (small) gpu.draw(stretch, { uTex: small });
    },
    resize(nw, nh) {
      w = nw;
      h = nh;
      fitSmall();
    },
    setScale(s) {
      if (s === scale) return;
      scale = s;
      fitSmall();
    },
    get scale() {
      return scale;
    },
  };
}
