// Spike (task T004): does this browser give WebGL2 and an exact float32 render target?
// Deliberately independent of the GPU toolkit, so a failure here means the environment,
// not our code. The toolkit's own tests are in toolkit.gpu.test.js.
// The last test (specs/006-sync-audio-visual task T085) also records what the toolkit's probe says, because the
// browser analysis (GLSL engine) and the audio-reactive dunes depend on it: if CI's software renderer stops
// offering these, their tests must fail here first, with a clear reason, rather than skip.
import { describe, expect, test } from "vitest";
import { probeGpu, resetProbeCache } from "../../studio/visualizations/_shared/gpu/index.js";

describe("headless browser WebGL", () => {
  test("provides WebGL2 with float render targets", () => {
    const gl = document.createElement("canvas").getContext("webgl2");
    expect(gl, "getContext('webgl2') returned null").not.toBeNull();
    expect(gl.getExtension("EXT_color_buffer_float")).toBeTruthy();
    expect(gl.getExtension("EXT_color_buffer_half_float")).toBeTruthy();
  });

  test("round-trips a float32 value exactly through a render target", () => {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl.getExtension("EXT_color_buffer_float");
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, 4, 0, gl.RGBA, gl.FLOAT, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    expect(gl.checkFramebufferStatus(gl.FRAMEBUFFER)).toBe(gl.FRAMEBUFFER_COMPLETE);
    gl.clearColor(0.1234567, 0.5, 0.25, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const px = new Float32Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px);
    expect(Math.abs(px[0] - 0.1234567)).toBeLessThan(1e-7);
    expect(px[1]).toBe(0.5);
    expect(px[2]).toBe(0.25);
  });

  test("also provides WebGL1 with half-float render targets (the 'older hardware' path)", () => {
    const gl = document.createElement("canvas").getContext("webgl");
    expect(gl).not.toBeNull();
    expect(gl.getExtension("OES_texture_half_float")).toBeTruthy();
    expect(gl.getExtension("EXT_color_buffer_half_float")).toBeTruthy();
  });

  test("offers what the GLSL analysis engine and the dunes need: WebGL 2, float targets, transform feedback", () => {
    resetProbeCache();
    const caps = probeGpu();
    const gl = document.createElement("canvas").getContext("webgl2");
    const interleaved = gl.getParameter(gl.MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS);
    console.info(
      `[probe] webgl2=${caps.webgl2} floatTarget=${caps.floatTarget} halfFloatTarget=${caps.halfFloatTarget} ` +
        `maxTransformFeedbackInterleavedComponents=${interleaved} renderer=${caps.renderer}`,
    );
    expect(caps.webgl2, "the toolkit's probe must report WebGL 2").toBe(true);
    expect(caps.floatTarget, "32-bit float render targets (the GLSL FFT)").toBe(true);
    expect(interleaved, "the dunes' particle state is 5 floats per particle").toBeGreaterThanOrEqual(5);
  });
});
