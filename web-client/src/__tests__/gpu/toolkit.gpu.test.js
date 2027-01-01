// The shared GPU toolkit against a real WebGL implementation (contracts/gpu-toolkit.md).
import { afterEach, describe, expect, test, vi } from "vitest";
import { openGpu, probeGpu, resetProbeCache } from "../../studio/visualizations/_shared/gpu/index.js";

const SOLID = `uniform vec4 uColor; void main() { gl_FragColor = uColor; }`;
const COPY = `uniform sampler2D uTex; varying vec2 vUv; void main() { gl_FragColor = texture2D(uTex, vUv); }`;

let opened = [];
function open(opts = {}, size = 16) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const gpu = openGpu(canvas, opts);
  if (gpu) opened.push(gpu);
  return gpu;
}

afterEach(() => {
  opened.forEach((g) => g.dispose());
  opened = [];
  delete globalThis.__VIZ_GL_VERSION__;
  window.history.replaceState(null, "", "/");
  resetProbeCache();
});

const px = (gpu, target, x = 0, y = 0) => {
  const out = new Uint8Array(4);
  gpu.readback(target, out, { x, y, w: 1, h: 1 });
  return [...out];
};
const pxf = (gpu, target, x = 0, y = 0) => {
  const out = new Float32Array(4);
  gpu.readback(target, out, { x, y, w: 1, h: 1 });
  return [...out];
};

describe("opening", () => {
  test("gives a WebGL2 Gpu with the capabilities the simulations need", () => {
    const gpu = open({ need: ["halfFloatTarget", "floatTarget"] });
    expect(gpu).not.toBeNull();
    expect(gpu.version).toBe(2);
    expect(gpu.caps).toMatchObject({ ok: true, floatTarget: true, halfFloatTarget: true, linearHalf: true });
    expect(gpu.caps.maxTexture).toBeGreaterThanOrEqual(2048);
    expect(gpu.isLost()).toBe(false);
  });

  test("returns null for a capability that is not there, or when forced off", () => {
    expect(open({ need: ["noSuchCapability"] })).toBeNull();
    expect(open({ ctx: { gpuForced: "off" } })).toBeNull();
    window.history.replaceState(null, "", "/?gpu=off");
    expect(open()).toBeNull();
  });

  test("the renderer's name comes from RENDERER; WEBGL_debug_renderer_info is asked for only behind the fixed name", () => {
    // Chromium answers RENDERER with "WebKit WebGL", so the probe takes the real name from the extension.
    expect(probeGpu().renderer).not.toBe("WebKit WebGL");
    // A browser that gives the real name (Firefox, which warns that the extension is deprecated): no extension.
    const proto = WebGL2RenderingContext.prototype;
    const getParameter = proto.getParameter;
    const asked = vi.spyOn(proto, "getExtension");
    vi.spyOn(proto, "getParameter").mockImplementation(function (p) {
      return p === this.RENDERER ? "Example GPU" : getParameter.call(this, p);
    });
    try {
      resetProbeCache();
      expect(probeGpu().renderer).toBe("Example GPU");
      expect(asked.mock.calls.map((c) => c[0])).not.toContain("WEBGL_debug_renderer_info");
    } finally {
      vi.restoreAllMocks();
    }
  });

  // The chaos game and the fern add points into a 32-bit float target: without EXT_float_blend, WebGL 2 refuses any
  // draw with blending into one.
  test("caps.floatBlend: additive blending into an rgba32f target adds exactly", () => {
    const gpu = open({ need: ["webgl2", "floatTarget", "floatBlend"] });
    expect(gpu.caps.floatBlend).toBe(true);
    const t = gpu.target({ w: 2, h: 2, format: "rgba32f" });
    const solid = gpu.program("solid", SOLID);
    gpu.draw(solid, { uColor: [0, 0, 0, 0] }, t, { clear: [0, 0, 0, 0] });
    for (let i = 0; i < 3; i++) gpu.draw(solid, { uColor: [0.5, 1, 2, 4096] }, t, { blend: "add" });
    expect(pxf(gpu, t, 1, 1)).toEqual([1.5, 3, 6, 12288]);
    expect(gpu.gl.getError()).toBe(gpu.gl.NO_ERROR);
    globalThis.__VIZ_GL_VERSION__ = 1;
    resetProbeCache();
    expect(probeGpu().floatBlend).toBe(false);
  });

  test("the probe is cached and does not leak a context per call", () => {
    resetProbeCache();
    const a = probeGpu({ need: ["floatTarget"] });
    const b = probeGpu({ need: ["floatTarget"] });
    expect(b).toBe(a);
  });
});

describe("programs and drawing", () => {
  test("draws a uniform color into an 8-bit target", () => {
    const gpu = open();
    const t = gpu.target({ w: 4, h: 4, format: "rgba8" });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [1, 0.5, 0, 1] }, t);
    const [r, g, b, a] = px(gpu, t, 2, 2);
    expect([r, b, a]).toEqual([255, 0, 255]);
    expect(Math.abs(g - 128)).toBeLessThanOrEqual(1);
  });

  test("a target passed as a uniform is bound as a texture", () => {
    const gpu = open();
    const a = gpu.target({ w: 4, h: 4 });
    const b = gpu.target({ w: 4, h: 4 });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [0, 1, 0, 1] }, a);
    gpu.draw(gpu.program("copy", COPY), { uTex: a }, b);
    expect(px(gpu, b, 1, 1)).toEqual([0, 255, 0, 255]);
  });

  test("a texture used as an input for the first time does not redirect the pass (lazy build)", () => {
    const gpu = open();
    const out = gpu.target({ w: 4, h: 4 });
    const fresh = gpu.target({ w: 4, h: 4 }); // never drawn into, never bound: built during this draw
    const prog = gpu.program("copyOver", `uniform sampler2D uTex; varying vec2 vUv; void main() { gl_FragColor = texture2D(uTex, vUv) + vec4(0.0, 0.0, 1.0, 1.0); }`);
    gpu.draw(prog, { uTex: fresh }, out);
    expect(px(gpu, out, 1, 1)).toEqual([0, 0, 255, 255]); // the pass wrote to `out`
    expect(px(gpu, fresh, 1, 1)).toEqual([0, 0, 0, 0]); // and not into the input it read from
  });

  test("a palette used for the first time in a draw lands in the target, not in the palette", () => {
    const gpu = open();
    const lut = new Uint8Array(256 * 3).fill(200);
    const palette = gpu.paletteTexture(lut);
    const out = gpu.target({ w: 4, h: 4 });
    gpu.draw(gpu.program("copy", COPY), { uTex: palette }, out);
    expect(px(gpu, out, 1, 0)[0]).toBe(200);
    expect(px(gpu, palette, 5, 0).slice(0, 3)).toEqual([200, 200, 200]); // the palette is untouched
  });

  test("a shader error names the shader and numbers the source lines", () => {
    const gpu = open();
    expect(() => gpu.program("broken", "void main() { gl_FragColor = nope; }")).not.toThrow(); // compiled lazily
    const t = gpu.target({ w: 2, h: 2 });
    let message = "";
    try {
      gpu.draw(gpu.program("broken", "void main() { gl_FragColor = nope; }"), {}, t);
    } catch (e) {
      message = e.message;
    }
    expect(message).toContain('Shader "broken"');
    expect(message).toContain("failed to compile");
    expect(message).toMatch(/\n\s*\d+: /);
  });

  test("a program can be built ahead, without asking for the result before it is there", async () => {
    const gpu = open();
    const links = vi.spyOn(gpu.gl, "linkProgram");
    const asked = vi.spyOn(gpu.gl, "getProgramParameter");
    const solid = gpu.program("ahead", SOLID);
    await gpu.ready(solid);
    const parallel = gpu.gl.getExtension("KHR_parallel_shader_compile");
    expect(links).toHaveBeenCalledTimes(parallel ? 1 : 0);
    if (parallel) {
      const questions = asked.mock.calls.map(([, what]) => what);
      expect(questions.indexOf(gpu.gl.LINK_STATUS)).toBe(questions.lastIndexOf(parallel.COMPLETION_STATUS_KHR) + 1);
    }
    await gpu.ready(solid);
    const t = gpu.target({ w: 2, h: 2, format: "rgba8" });
    gpu.draw(solid, { uColor: [1, 0, 0, 1] }, t);
    expect(px(gpu, t)).toEqual([255, 0, 0, 255]);
    expect(links).toHaveBeenCalledTimes(1);
  });

  test("built ahead, a broken program is the same error; and a context given back meanwhile is none", async () => {
    const gpu = open();
    if (!gpu.gl.getExtension("KHR_parallel_shader_compile")) return;
    await expect(gpu.ready(gpu.program("broken-ahead", "void main() { gl_FragColor = nonsense; }"))).rejects.toThrow(/broken-ahead.*fragment.*failed to compile/s);
    const pending = gpu.ready(gpu.program("never", SOLID));
    gpu.dispose();
    await expect(pending).resolves.toBeUndefined();
  });

  test("a program is compiled once per name", () => {
    const gpu = open();
    expect(gpu.program("solid", SOLID)).toBe(gpu.program("solid", SOLID));
  });
});

describe("targets", () => {
  test("8-bit upload and readback round-trip, including a region", () => {
    const gpu = open();
    const t = gpu.target({ w: 4, h: 4, format: "rgba8" });
    const data = new Uint8Array(4 * 4 * 4).map((_, i) => (i * 7) % 256);
    gpu.upload(t, data);
    const out = new Uint8Array(data.length);
    gpu.readback(t, out);
    expect([...out]).toEqual([...data]);
    gpu.upload(t, new Uint8Array([9, 8, 7, 6]), { x: 1, y: 2, w: 1, h: 1 });
    expect(px(gpu, t, 1, 2)).toEqual([9, 8, 7, 6]);
  });

  test("a 32-bit float target keeps values exactly", () => {
    const gpu = open({ need: ["floatTarget"] });
    const t = gpu.target({ w: 2, h: 2, format: "rgba32f" });
    const data = new Float32Array([0.1234567, -2.5, 1e-7, 123456.75, ...new Array(12).fill(0.5)]);
    gpu.upload(t, data);
    const out = new Float32Array(16);
    gpu.readback(t, out);
    expect([...out.slice(0, 4)]).toEqual([...data.slice(0, 4)]);
  });

  test("a half-float target can be rendered into and read back", () => {
    const gpu = open({ need: ["halfFloatTarget"] });
    const t = gpu.target({ w: 4, h: 4, format: "rgba16f" });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [0.25, 1.5, -0.5, 1] }, t);
    const [r, g, b] = pxf(gpu, t, 1, 1);
    expect(r).toBeCloseTo(0.25, 3);
    expect(g).toBeCloseTo(1.5, 3);
    expect(b).toBeCloseTo(-0.5, 3);
  });

  test("a pair swaps what is read and what is written", () => {
    const gpu = open();
    const p = gpu.pair({ w: 4, h: 4 });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [1, 0, 0, 1] }, p.write);
    p.swap();
    expect(px(gpu, p.read, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(px(gpu, p.write, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  test("resize with keep copies the old content into the new size; without keep it clears", () => {
    const gpu = open();
    const t = gpu.target({ w: 4, h: 4, filter: "nearest" });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [0, 0, 1, 1] }, t);
    gpu.resize(t, 8, 6, { keep: true });
    expect([t.w, t.h]).toEqual([8, 6]);
    expect(px(gpu, t, 4, 3)).toEqual([0, 0, 255, 255]);
    gpu.resize(t, 4, 4);
    expect(px(gpu, t, 2, 2)).toEqual([0, 0, 0, 0]);
  });

  test("a palette lookup becomes a 256 x 1 texture with the same colors", () => {
    const gpu = open();
    const lut = new Uint8Array(256 * 3).map((_, i) => (i * 5) % 256);
    const tex = gpu.paletteTexture(lut);
    expect([tex.w, tex.h]).toEqual([256, 1]);
    expect(px(gpu, tex, 0, 0).slice(0, 3)).toEqual([lut[0], lut[1], lut[2]]);
    expect(px(gpu, tex, 255, 0).slice(0, 3)).toEqual([lut[255 * 3], lut[255 * 3 + 1], lut[255 * 3 + 2]]);
    expect(gpu.paletteTexture(lut)).toBe(tex); // cached per lookup table
  });
});

describe("instanced drawing", () => {
  test("draws one quad per instance at the per-instance offset", () => {
    const gpu = open({}, 8);
    const vs = `attribute vec2 aCorner; attribute vec2 aOffset; void main() { gl_Position = vec4(aCorner * 0.2 + aOffset, 0.0, 1.0); }`;
    const fs = `void main() { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); }`;
    const prog = gpu.program("instanced", fs, { vertex: vs, attributes: ["aCorner", "aOffset"] });
    const corners = gpu.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]));
    const offsets = gpu.buffer(new Float32Array([-0.5, -0.5, 0.5, 0.5]));
    gpu.draw(prog, {}, null, { clear: [0, 0, 0, 1], instanced: {
      vertexCount: 6, instanceCount: 2,
      attributes: [{ buffer: corners, size: 2, divisor: 0 }, { buffer: offsets, size: 2, divisor: 1 }],
    } });
    const canvasTarget = { w: 8, h: 8, fbo: null };
    const read = (x, y) => {
      const out = new Uint8Array(4);
      gpu.readback(canvasTarget, out, { x, y, w: 1, h: 1 });
      return [...out];
    };
    expect(read(2, 2)).toEqual([255, 255, 0, 255]); // first instance, lower left
    expect(read(5, 5)).toEqual([255, 255, 0, 255]); // second instance, upper right
    expect(read(5, 2)).toEqual([0, 0, 0, 255]); // between them: untouched
  });
});

describe("context loss", () => {
  const nextEvent = (canvas, name) => new Promise((r) => canvas.addEventListener(name, r, { once: true }));
  // restoreContext() is ignored if it runs before the browser has finished handling the loss (for
  // example in the microtask right after the event), so let the event task end first.
  const settle = () => new Promise((r) => setTimeout(r, 30));

  test("is reported, draws become no-ops, and after a restore drawing works again", async () => {
    const lost = vi.fn();
    const restored = vi.fn();
    const gpu = open();
    gpu.onLost(lost);
    gpu.onRestored(restored);
    const t = gpu.target({ w: 4, h: 4 });
    const prog = gpu.program("solid", SOLID);
    gpu.draw(prog, { uColor: [1, 0, 0, 1] }, t);
    const ext = gpu.gl.getExtension("WEBGL_lose_context");
    const p1 = nextEvent(gpu.canvas, "webglcontextlost");
    ext.loseContext();
    await p1;
    await settle();
    expect(gpu.isLost()).toBe(true);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(() => gpu.draw(prog, { uColor: [0, 1, 0, 1] }, t)).not.toThrow();
    const p2 = nextEvent(gpu.canvas, "webglcontextrestored");
    ext.restoreContext();
    await p2;
    expect(gpu.isLost()).toBe(false);
    expect(restored).toHaveBeenCalledTimes(1);
    // The old target and program are rebuilt on first use. Their content is gone: the module re-initializes.
    gpu.draw(prog, { uColor: [0, 0, 1, 1] }, t);
    expect(px(gpu, t, 1, 1)).toEqual([0, 0, 255, 255]);
  });

  test("a context that is not restored in time is reported as unrecovered", async () => {
    const onUnrecovered = vi.fn();
    const gpu = open({ onUnrecovered, unrecoveredMs: 80 });
    gpu.gl.getExtension("WEBGL_lose_context").loseContext();
    await new Promise((r) => setTimeout(r, 250));
    expect(onUnrecovered).toHaveBeenCalledTimes(1);
  });

  test("without a handler, the shell is asked to restart on the processor path", async () => {
    const requestRestart = vi.fn();
    const gpu = open({ ctx: { requestRestart }, unrecoveredMs: 80 });
    gpu.gl.getExtension("WEBGL_lose_context").loseContext();
    await new Promise((r) => setTimeout(r, 250));
    expect(requestRestart).toHaveBeenCalledWith({ forceProcessor: true });
  });

  test("a restore in time cancels the unrecovered report", async () => {
    const onUnrecovered = vi.fn();
    const gpu = open({ onUnrecovered, unrecoveredMs: 300 });
    const ext = gpu.gl.getExtension("WEBGL_lose_context");
    const p1 = nextEvent(gpu.canvas, "webglcontextlost");
    ext.loseContext();
    await p1;
    await settle();
    const p2 = nextEvent(gpu.canvas, "webglcontextrestored");
    ext.restoreContext();
    await p2;
    await new Promise((r) => setTimeout(r, 450));
    expect(onUnrecovered).not.toHaveBeenCalled();
  });
});

describe("dispose", () => {
  test("releases the context: opening and disposing 30 times in a row keeps working (SC-007)", () => {
    for (let i = 0; i < 30; i++) {
      const gpu = open({}, 8);
      expect(gpu, `open #${i + 1}`).not.toBeNull();
      const t = gpu.target({ w: 4, h: 4 });
      gpu.draw(gpu.program("solid", SOLID), { uColor: [1, 1, 1, 1] }, t);
      expect(px(gpu, t, 0, 0)).toEqual([255, 255, 255, 255]);
      gpu.dispose();
    }
    const last = open({}, 8);
    expect(last).not.toBeNull();
  });

  test("calls after dispose do nothing and do not throw", () => {
    const gpu = open();
    const t = gpu.target({ w: 2, h: 2 });
    const prog = gpu.program("solid", SOLID);
    gpu.dispose();
    expect(() => {
      gpu.draw(prog, { uColor: [1, 1, 1, 1] }, t);
      gpu.upload(t, new Uint8Array(16));
      gpu.readback(t, new Uint8Array(16));
      gpu.dispose();
    }).not.toThrow();
  });
});

describe("WebGL 2 additions (specs/006-sync-audio-visual contracts/gpu-toolkit-webgl2.md)", () => {
  const nextEvent = (canvas, name) => new Promise((r) => canvas.addEventListener(name, r, { once: true }));
  const settle = () => new Promise((r) => setTimeout(r, 30));
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  /**
   * Polls a read-back handle once per animation frame until it gives data. One frame is usual and a few are normal
   * (contracts/gpu-toolkit-webgl2.md §6), but when the whole GPU project runs, its files share one software renderer
   * and a fence can take many seconds of frames, so the wait is bounded by time (30 s), not by a frame count.
   */
  async function pollUntilData(handle, ms = 30000) {
    const end = performance.now() + ms;
    let got = handle.poll();
    while (!got && performance.now() < end) {
      await frame();
      got = handle.poll();
    }
    return got;
  }
  async function loseAndRestore(gpu, between = () => {}) {
    const ext = gpu.gl.getExtension("WEBGL_lose_context");
    const lost = nextEvent(gpu.canvas, "webglcontextlost");
    ext.loseContext();
    await lost;
    await settle();
    await between();
    const restored = nextEvent(gpu.canvas, "webglcontextrestored");
    ext.restoreContext();
    await restored;
  }

  test("caps.webgl2 says the context is WebGL 2, and can be asked for", () => {
    const gpu = open({ need: ["webgl2"] });
    expect(gpu).not.toBeNull();
    expect(gpu.caps.webgl2).toBe(true);
    expect(probeGpu().webgl2).toBe(true);
  });

  test("a glsl: 300 program addresses texels exactly with texelFetch", () => {
    const gpu = open({ need: ["floatTarget"] });
    const a = gpu.target({ w: 8, h: 4, format: "rgba32f" });
    const b = gpu.target({ w: 8, h: 4, format: "rgba32f" });
    const coords = gpu.program(
      "t300:coords",
      `out vec4 fragColor;
void main() { ivec2 c = ivec2(gl_FragCoord.xy); fragColor = vec4(float(c.x), float(c.y), 1.0, 0.0); }`,
      { glsl: 300 },
    );
    const doubled = gpu.program(
      "t300:fetch",
      `uniform highp sampler2D uTex;
out vec4 fragColor;
void main() { fragColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0) * 2.0; }`,
      { glsl: 300 },
    );
    gpu.draw(coords, {}, a);
    gpu.draw(doubled, { uTex: a }, b);
    const out = new Float32Array(8 * 4 * 4);
    gpu.readback(b, out);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 8; x++) {
        const i = (y * 8 + x) * 4;
        expect([out[i], out[i + 1], out[i + 2], out[i + 3]]).toEqual([2 * x, 2 * y, 2, 0]);
      }
    }
  });

  test("a transform feedback program writes its varyings into a buffer", () => {
    const gpu = open();
    const gl = gpu.gl;
    const prog = gpu.program("t300:tf", `out vec4 fragColor; void main() { fragColor = vec4(0.0); }`, {
      glsl: 300,
      vertex: `out float vOut; void main() { vOut = float(gl_VertexID) * 2.0; gl_Position = vec4(0.0); gl_PointSize = 1.0; }`,
      attributes: [],
      transformFeedback: { varyings: ["vOut"], mode: "interleaved" },
    });
    const buf = gpu.buffer(new Float32Array(64), { dynamic: true });
    expect(gpu.useProgram(prog, {})).toBeInstanceOf(WebGLProgram);
    const tf = gl.createTransformFeedback();
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buf.glBuffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, 64);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    const out = new Float32Array(64);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.glBuffer);
    gl.getBufferSubData(gl.ARRAY_BUFFER, 0, out);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    expect([...out]).toEqual(Array.from({ length: 64 }, (_, i) => i * 2));
  });

  test("uniformBlocks binds a uniform block to its binding point, again after a restore", async () => {
    const gpu = open({ need: ["floatTarget"] });
    const gl = gpu.gl;
    const t = gpu.target({ w: 2, h: 2, format: "rgba32f" });
    const prog = gpu.program(
      "t300:ubo",
      `layout(std140) uniform Frame { vec4 uValue; };
out vec4 fragColor;
void main() { fragColor = uValue; }`,
      { glsl: 300, uniformBlocks: { Frame: 0 } },
    );
    const ubo = gpu.buffer(new Float32Array([0.25, 0.5, 0.75, 1]), { dynamic: true });
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo.glBuffer);
    gpu.draw(prog, {}, t);
    expect(pxf(gpu, t)).toEqual([0.25, 0.5, 0.75, 1]);
    await loseAndRestore(gpu);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo.glBuffer);
    gpu.draw(prog, {}, t);
    expect(pxf(gpu, t)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  test("useProgram builds a program, makes it current and binds its textures; while lost it returns null", async () => {
    const gpu = open();
    const gl = gpu.gl;
    const src = gpu.target({ w: 2, h: 2 });
    const prog = gpu.program(
      "t300:use",
      `uniform sampler2D uTex;
in vec2 vUv;
out vec4 fragColor;
void main() { fragColor = texture(uTex, vUv); }`,
      { glsl: 300 },
    );
    const p = gpu.useProgram(prog, { uTex: src });
    expect(p).toBeInstanceOf(WebGLProgram);
    expect(gl.getParameter(gl.CURRENT_PROGRAM)).toBe(p);
    gl.activeTexture(gl.TEXTURE0);
    expect(gl.getParameter(gl.TEXTURE_BINDING_2D)).toBe(src.texture);
    await loseAndRestore(gpu, () => expect(gpu.useProgram(prog, { uTex: src })).toBeNull());
    expect(gpu.useProgram(prog, { uTex: src })).toBeInstanceOf(WebGLProgram);
  });

  test('blend: "under" writes the source under what the target already holds', () => {
    const gpu = open();
    const t = gpu.target({ w: 2, h: 2, format: "rgba8" });
    const solid = gpu.program("solid", SOLID);
    gpu.draw(solid, { uColor: [0, 0.25, 0, 0.5] }, t);
    gpu.draw(solid, { uColor: [0.5, 0, 0, 0.5] }, t, { blend: "under" });
    // dst + src·(1 − dst.a) = (0.25, 0.25, 0, 0.75)
    const [r, g, b, a] = px(gpu, t);
    expect(Math.abs(r - 0.25 * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(g - 0.25 * 255)).toBeLessThanOrEqual(1);
    expect(b).toBe(0);
    expect(Math.abs(a - 0.75 * 255)).toBeLessThanOrEqual(1);
  });

  // A result normally arrives on the next frame; frame timing in a software renderer varies (pollUntilData).
  test("readbackAsync gives the same data as readback within a few animation frames", async () => {
    const gpu = open({ need: ["floatTarget"] });
    const t = gpu.target({ w: 4, h: 2, format: "rgba32f" });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [0.125, 0.5, 2.5, 1] }, t);
    const expected = new Float32Array(4 * 2 * 4);
    gpu.readback(t, expected);
    const handle = gpu.readbackAsync(t);
    const got = await pollUntilData(handle);
    expect(got).toBeInstanceOf(Float32Array);
    expect([...got]).toEqual([...expected]);
    expect(handle.done).toBe(true);
    expect(handle.poll()).toBeNull();
  });

  // Chrome keeps a shadow copy of a READ-usage buffer from each fence after the buffer was written, and counts bufferData
  // as a write. A buffer written again while it still holds a copy logs "READ-usage buffer was written, then fenced, but
  // written again before being read back" on every read-back, until the console stops with "too many errors". So a
  // pooled buffer gets new storage (which drops the copy) right before it is written, with no fence in between: if new
  // storage came when the buffer went back to the pool, the fence of another read-back started in the same frame would
  // take a copy of it. Firefox warns on getBufferSubData from a buffer without a _READ usage, so the usage stays
  // STREAM_READ (contracts/gpu-toolkit-webgl2.md §4).
  test("each read-back gives a pooled buffer new STREAM_READ storage, then writes it, then fences, with nothing between", async () => {
    const gpu = open({ need: ["floatTarget"] });
    const gl = gpu.gl;
    const t = gpu.target({ w: 4, h: 2, format: "rgba32f" });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [1, 2, 3, 4] }, t);
    const log = [];
    const bound = () => gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    const spy = (name, record) => {
      const original = gl[name];
      gl[name] = function (...args) {
        record(args);
        return original.apply(this, args);
      };
      return () => delete gl[name];
    };
    const undo = [
      spy("bufferData", ([target, , usage]) => target === gl.PIXEL_PACK_BUFFER && log.push({ op: "storage", buf: bound(), usage })),
      spy("readPixels", (args) => typeof args[6] === "number" && log.push({ op: "write", buf: bound() })),
      spy("fenceSync", () => log.push({ op: "fence" })),
    ];
    try {
      // As the analyser does: read every finished read-back, then start several new ones.
      let pending = [gpu.readbackAsync(t), gpu.readbackAsync(t)];
      for (let round = 0; round < 3; round++) {
        for (const h of pending) expect(await pollUntilData(h)).toBeInstanceOf(Float32Array);
        pending = [gpu.readbackAsync(t), gpu.readbackAsync(t)];
      }
      pending.forEach((h) => h.cancel());
      const got = await pollUntilData(gpu.readbackAsync(t));
      expect([...got.subarray(0, 4)]).toEqual([1, 2, 3, 4]);
    } finally {
      undo.forEach((u) => u());
    }
    const writes = log.flatMap((e, i) => (e.op === "write" ? [i] : []));
    expect(writes).toHaveLength(9);
    expect(new Set(writes.map((i) => log[i].buf)).size, "the pool reuses its buffers").toBeLessThan(9);
    for (const i of writes) {
      expect(log[i - 1], "new storage for this buffer just before the write").toMatchObject({ op: "storage", buf: log[i].buf, usage: gl.STREAM_READ });
      expect(log[i + 1], "the fence just after").toMatchObject({ op: "fence" });
    }
    expect(gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING)).toBeNull();
    expect(gl.getError()).toBe(gl.NO_ERROR);
  });

  // The WebGL 2 specification: texStorage2D "should be considered a preferred alternative to texImage2D".
  test("a target has immutable storage of one level (texStorage2D), and a new size gives a new texture", () => {
    const gpu = open({ need: ["floatTarget", "halfFloatTarget"] });
    const gl = gpu.gl;
    const immutable = (t) => {
      gl.bindTexture(gl.TEXTURE_2D, t.texture);
      return [gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_IMMUTABLE_FORMAT), gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_IMMUTABLE_LEVELS)];
    };
    for (const format of ["rgba8", "rgba16f", "rgba32f"]) expect(immutable(gpu.target({ w: 3, h: 2, format })), format).toEqual([true, 1]);
    const t = gpu.target({ w: 2, h: 2 });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [1, 0, 0, 1] }, t);
    const before = t.texture;
    gpu.resize(t, 4, 4, { keep: true });
    expect(t.texture).not.toBe(before);
    expect(immutable(t)).toEqual([true, 1]);
    expect(px(gpu, t, 3, 3)).toEqual([255, 0, 0, 255]);
    expect(gl.getError()).toBe(gl.NO_ERROR);
  });

  test("a half-float target made with float data holds that data", () => {
    const gpu = open({ need: ["halfFloatTarget"] });
    const t = gpu.target({ w: 2, h: 1, format: "rgba16f", data: new Float32Array([0.5, 1, 2, 4, -1, 0.25, 8, 16]) });
    expect(pxf(gpu, t, 0, 0)).toEqual([0.5, 1, 2, 4]);
    expect(pxf(gpu, t, 1, 0)).toEqual([-1, 0.25, 8, 16]);
    expect(gpu.gl.getError()).toBe(gpu.gl.NO_ERROR);
  });

  test("a sampled target holds float data for shaders without the float render extension, and cannot be drawn into or read back", () => {
    const gpu = open();
    gpu.caps.floatTarget = false; // as on a device without EXT_color_buffer_float
    expect(() => gpu.target({ w: 2, h: 1, format: "rgba32f" })).toThrow(/cannot render to 32-bit float/);
    const values = new Float32Array([1.5, -2.25, 3e-20, 7e7, -0.1, 0.2, 1e-12, 123456.789]);
    const data = gpu.target({ w: 2, h: 1, format: "rgba32f", sampled: true, data: values });
    expect(data.sampled).toBe(true);
    expect(data.fbo).toBeNull();
    // Each value comes out exactly: its 32 bits, split into four bytes, through an 8-bit target.
    const BITS = `uniform sampler2D uData;
      out vec4 fragColor;
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        uint b = floatBitsToUint(texelFetch(uData, ivec2(p.x / 4, 0), 0)[p.x % 4]);
        fragColor = vec4(uvec4(b, b >> 8, b >> 16, b >> 24) & 255u) / 255.0;
      }`;
    const out = gpu.target({ w: 8, h: 1 });
    gpu.draw(gpu.program("bits", BITS, { glsl: 300 }), { uData: data }, out);
    const bytes = new Uint8Array(32);
    gpu.readback(out, bytes);
    expect([...new Float32Array(bytes.buffer)]).toEqual([...values]);
    const later = new Float32Array([9, 8, 7, 6]);
    gpu.upload(data, later, { x: 1, y: 0, w: 1, h: 1 });
    gpu.draw(gpu.program("bits", BITS, { glsl: 300 }), { uData: data }, out);
    gpu.readback(out, bytes);
    expect([...new Float32Array(bytes.buffer)]).toEqual([...values.subarray(0, 4), ...later]);
    expect(() => gpu.readback(data, new Float32Array(8))).toThrow(/sampled/);
    expect(() => gpu.readbackAsync(data)).toThrow(/sampled/);
    expect(gpu.gl.getError()).toBe(gpu.gl.NO_ERROR);
  });

  test("an open read-back handle is lost with the context; a new one works after the restore", async () => {
    const gpu = open({ need: ["floatTarget"] });
    const solid = gpu.program("solid", SOLID);
    const t = gpu.target({ w: 2, h: 2, format: "rgba32f" });
    gpu.draw(solid, { uColor: [1, 2, 3, 4] }, t);
    const handle = gpu.readbackAsync(t);
    await loseAndRestore(gpu, () => {
      expect(handle.poll()).toBeNull();
      expect(handle.lost).toBe(true);
    });
    expect(handle.poll()).toBeNull();
    gpu.draw(solid, { uColor: [1, 2, 3, 4] }, t);
    const again = gpu.readbackAsync(t);
    const got = await pollUntilData(again);
    expect(got).toBeInstanceOf(Float32Array);
    expect([...got.subarray(0, 4)]).toEqual([1, 2, 3, 4]);
  });

  test("after a direct draw that follows the state rules, a plain draw() gives the same pixels", () => {
    const gpu = open();
    const gl = gpu.gl;
    const t = gpu.target({ w: 4, h: 4 });
    const solid = gpu.program("solid", SOLID);
    gpu.draw(solid, { uColor: [0.2, 0.4, 0.6, 1] }, t);
    const before = px(gpu, t, 1, 1);
    // A dunes-style direct draw: a vertex array, transform feedback, rasterizer discard.
    const tfProg = gpu.program("t300:tf2", `out vec4 fragColor; void main() { fragColor = vec4(0.0); }`, {
      glsl: 300,
      vertex: `in float aX; out float vOut; void main() { vOut = aX; gl_Position = vec4(0.0); gl_PointSize = 1.0; }`,
      attributes: ["aX"],
      transformFeedback: { varyings: ["vOut"], mode: "interleaved" },
    });
    const src = gpu.buffer(new Float32Array([1, 2, 3, 4]));
    const dst = gpu.buffer(new Float32Array(4), { dynamic: true });
    gpu.useProgram(tfProg, {});
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, src.glBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
    const tf = gl.createTransformFeedback();
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, dst.glBuffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, 4);
    gl.endTransformFeedback();
    // The restore rules (gpu-toolkit-webgl2.md §5).
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.bindVertexArray(null);
    gpu.draw(solid, { uColor: [0.2, 0.4, 0.6, 1] }, t, { clear: [0, 0, 0, 0] });
    expect(px(gpu, t, 1, 1)).toEqual(before);
    expect(gl.getError()).toBe(gl.NO_ERROR);
  });

  test("on WebGL 1: caps.webgl2 is false, and glsl: 300 programs and readbackAsync throw", () => {
    globalThis.__VIZ_GL_VERSION__ = 1;
    resetProbeCache();
    const gpu = open();
    expect(gpu.version).toBe(1);
    expect(gpu.caps.webgl2).toBe(false);
    expect(() => gpu.program("t300:v1", `out vec4 fragColor; void main() { fragColor = vec4(1.0); }`, { glsl: 300 })).toThrow(/needs WebGL 2/);
    const t = gpu.target({ w: 2, h: 2 });
    expect(() => gpu.readbackAsync(t)).toThrow(/needs WebGL 2/);
  });
});

describe("the WebGL1 path (older hardware)", () => {
  test("opens a WebGL1 context with the same Gpu API", () => {
    globalThis.__VIZ_GL_VERSION__ = 1;
    resetProbeCache();
    const gpu = open({ need: ["halfFloatTarget"] });
    expect(gpu).not.toBeNull();
    expect(gpu.version).toBe(1);
    const t = gpu.target({ w: 4, h: 4, format: "rgba8" });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [1, 0, 1, 1] }, t);
    expect(px(gpu, t, 1, 1)).toEqual([255, 0, 255, 255]);
    const h = gpu.target({ w: 4, h: 4, format: "rgba16f" });
    gpu.draw(gpu.program("solid", SOLID), { uColor: [0.5, 0.5, 0.5, 1] }, h);
    gpu.draw(gpu.program("copy", COPY), { uTex: h }, t);
    expect(px(gpu, t, 1, 1)[0]).toBeGreaterThan(120); // 0.5 survived the half-float round trip
  });

  test("instancing works through ANGLE_instanced_arrays", () => {
    globalThis.__VIZ_GL_VERSION__ = 1;
    resetProbeCache();
    const gpu = open({}, 8);
    expect(gpu.version).toBe(1);
    const vs = `attribute vec2 aCorner; attribute vec2 aOffset; void main() { gl_Position = vec4(aCorner * 0.2 + aOffset, 0.0, 1.0); }`;
    const prog = gpu.program("instanced1", `void main() { gl_FragColor = vec4(1.0); }`, { vertex: vs, attributes: ["aCorner", "aOffset"] });
    const corners = gpu.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]));
    const offsets = gpu.buffer(new Float32Array([-0.5, -0.5, 0.5, 0.5]));
    gpu.draw(prog, {}, null, { clear: [0, 0, 0, 1], instanced: {
      vertexCount: 6, instanceCount: 2,
      attributes: [{ buffer: corners, size: 2, divisor: 0 }, { buffer: offsets, size: 2, divisor: 1 }],
    } });
    const out = new Uint8Array(4);
    gpu.readback({ w: 8, h: 8, fbo: null }, out, { x: 5, y: 5, w: 1, h: 1 });
    expect([...out]).toEqual([255, 255, 255, 255]);
  });
});
