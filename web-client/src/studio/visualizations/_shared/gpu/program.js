// Shader programs: compiled lazily, once per name, rebuilt after a context restore.
// Shaders are GLSL ES 1.00 (no #version line), which WebGL 1 and WebGL 2 both accept
// (specs/005-.../research.md R1). On WebGL 2, a program can ask for GLSL ES 3.00 with
// `{ glsl: 300 }`, and for transform feedback and uniform-block bindings
// (specs/006-sync-audio-visual/contracts/gpu-toolkit-webgl2.md).

/** Full-screen triangle; provides vUv in 0..1. */
export const DEFAULT_VERTEX = `attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

/** The same triangle in GLSL ES 3.00 (the default vertex shader of a `glsl: 300` program). */
export const DEFAULT_VERTEX_300 = `in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const numbered = (src) =>
  src
    .split("\n")
    .map((l, i) => `${String(i + 1).padStart(4)}: ${l}`)
    .join("\n");

const ASK_EVERY_MS = 30;

/** Marks a value that draw() should bind as a texture. Set by targets.js. */
export const IS_TARGET = Symbol("gpu.target");

const PREFIX_300 = ["#version 300 es", "precision highp float;", "precision highp int;", "precision highp sampler2D;"].join("\n") + "\n";

export function createPrograms(core) {
  const records = new Map();

  function prefix(stage, glsl) {
    if (glsl === 300) return PREFIX_300; // WebGL 2 filters half floats itself: no MANUAL_FILTER
    const lines = [];
    if (stage === "fragment") {
      lines.push("#ifdef GL_FRAGMENT_PRECISION_HIGH", "precision highp float;", "#else", "precision mediump float;", "#endif");
      // Shaders that filter half-float textures read four texels and mix them by hand when the
      // hardware cannot filter them (WebGL 1 without OES_texture_half_float_linear).
      if (!core.caps.linearHalf) lines.push("#define MANUAL_FILTER");
    }
    return lines.length ? lines.join("\n") + "\n" : "";
  }

  function compile(type, stage, src, rec) {
    const gl = core.gl;
    const shader = gl.createShader(type);
    const full = prefix(stage, rec.glsl) + src;
    gl.shaderSource(shader, full);
    gl.compileShader(shader);
    return { shader, stage, full };
  }

  /** Hands a program to the browser without asking how it went: every question waits for the answer. */
  function start(rec) {
    const gl = core.gl;
    const shaders = [compile(gl.VERTEX_SHADER, "vertex", rec.vertex, rec), compile(gl.FRAGMENT_SHADER, "fragment", rec.fragment, rec)];
    const program = gl.createProgram();
    for (const { shader } of shaders) gl.attachShader(program, shader);
    rec.attributes.forEach((a, i) => gl.bindAttribLocation(program, i, a));
    if (rec.transformFeedback) {
      const { varyings, mode = "interleaved" } = rec.transformFeedback;
      gl.transformFeedbackVaryings(program, varyings, mode === "separate" ? gl.SEPARATE_ATTRIBS : gl.INTERLEAVED_ATTRIBS);
    }
    gl.linkProgram(program);
    return { program, shaders };
  }

  function build(rec, { program, shaders } = start(rec)) {
    const gl = core.gl;
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
    const broken = linked ? null : shaders.find(({ shader }) => !gl.getShaderParameter(shader, gl.COMPILE_STATUS));
    const log = linked ? "" : broken ? gl.getShaderInfoLog(broken.shader) : gl.getProgramInfoLog(program);
    for (const { shader } of shaders) gl.deleteShader(shader);
    if (!linked) {
      gl.deleteProgram(program);
      if (broken) throw new Error(`Shader "${rec.name}" (${broken.stage}) failed to compile:\n${log}\n${numbered(broken.full)}`);
      throw new Error(`Shader "${rec.name}" failed to link:\n${log}`);
    }
    // GLSL ES 3.00 has no layout(binding = n): a block's binding point can only be set here, after every link.
    if (rec.uniformBlocks) {
      for (const [block, binding] of Object.entries(rec.uniformBlocks)) {
        const index = gl.getUniformBlockIndex(program, block);
        if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, index, binding);
      }
    }
    rec.program = program;
    rec.locations = new Map();
    rec.gen = core.gen;
  }

  /**
   * Builds a program in the background, if the browser can tell when it is done; otherwise it is built on first use, as
   * ever. Resolves when it is ready, also for a context that was lost or given back meanwhile.
   */
  async function ready(rec) {
    const gl = core.gl;
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    if (!parallel || core.lost || core.disposed || (rec.program && rec.gen === core.gen)) return;
    const { gen } = core;
    const started = start(rec);
    for (;;) {
      await new Promise((r) => setTimeout(r, ASK_EVERY_MS));
      if (core.lost || core.disposed || gen !== core.gen || (rec.program && rec.gen === gen)) return;
      if (gl.getProgramParameter(started.program, parallel.COMPLETION_STATUS_KHR)) return build(rec, started);
    }
  }

  /**
   * Same name, same program: the first source wins. Compiles on first use.
   * Options: `vertex`, `attributes` (bound to locations 0, 1, …), and on WebGL 2 only: `glsl: 300`,
   * `transformFeedback: { varyings, mode: "interleaved" | "separate" }`, `uniformBlocks: { Block: binding }`.
   */
  function program(name, fragment, { vertex, attributes = ["aPosition"], glsl = 100, transformFeedback = null, uniformBlocks = null } = {}) {
    let rec = records.get(name);
    if (!rec) {
      if (glsl === 300 && core.version !== 2) throw new Error(`Program "${name}" needs WebGL 2 (glsl: 300).`);
      if (transformFeedback && glsl !== 300) throw new Error(`Program "${name}": transform feedback needs glsl: 300.`);
      rec = {
        name,
        fragment,
        vertex: vertex ?? (glsl === 300 ? DEFAULT_VERTEX_300 : DEFAULT_VERTEX),
        attributes,
        glsl,
        transformFeedback,
        uniformBlocks,
        program: null,
        locations: new Map(),
        gen: -1,
      };
      records.set(name, rec);
    }
    return rec;
  }

  /** Makes sure the program exists on the current context, then makes it current. */
  function use(rec) {
    const gl = core.gl;
    if (!rec.program || rec.gen !== core.gen) build(rec);
    gl.useProgram(rec.program);
    return rec.program;
  }

  function location(rec, name) {
    if (!rec.locations.has(name)) rec.locations.set(name, core.gl.getUniformLocation(rec.program, name));
    return rec.locations.get(name);
  }

  /**
   * Sets uniforms on the current program. Numbers are floats; `{ int: n }` is an integer; arrays of
   * 2, 3 or 4 are vectors; longer arrays are float arrays; a target is bound to the next texture unit.
   */
  function setUniforms(rec, uniforms) {
    const gl = core.gl;
    let unit = 0;
    for (const [name, v] of Object.entries(uniforms)) {
      const loc = location(rec, name);
      if (loc === null) continue; // the compiler removed an unused uniform
      if (typeof v === "number") gl.uniform1f(loc, v);
      else if (typeof v === "boolean") gl.uniform1f(loc, v ? 1 : 0);
      else if (v && v[IS_TARGET]) {
        v.bind(unit);
        gl.uniform1i(loc, unit);
        unit += 1;
      } else if (v && typeof v === "object" && "int" in v) gl.uniform1i(loc, v.int);
      else if (Array.isArray(v) || ArrayBuffer.isView(v)) {
        if (v.length === 1) gl.uniform1f(loc, v[0]);
        else if (v.length === 2) gl.uniform2f(loc, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(loc, v[0], v[1], v[2]);
        else if (v.length === 4) gl.uniform4f(loc, v[0], v[1], v[2], v[3]);
        else gl.uniform1fv(loc, v);
      }
    }
  }

  /**
   * For modules that issue their own draw calls (transform feedback, points): what draw() does before it
   * draws. Returns the WebGLProgram, or null while the context is lost or the Gpu is disposed.
   */
  function useProgram(rec, uniforms = {}) {
    if (core.lost || core.disposed) return null;
    use(rec);
    setUniforms(rec, uniforms);
    return rec.program;
  }

  function dispose() {
    for (const rec of records.values()) {
      if (rec.program) core.gl.deleteProgram(rec.program);
      rec.program = null;
    }
    records.clear();
  }

  return { program, ready, use, setUniforms, useProgram, dispose };
}
