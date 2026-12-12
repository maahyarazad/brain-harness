// The dunes' GPU passes (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §3, §5–§7, §13; BP §3–§6).
// step() runs pass 4 (the particles, by transform feedback) and the band envelope pass; render() runs passes 1–8:
// the voxel-space columns, the horizon (occlusion), the surface, the particles and motes into a transparent layer,
// the terrain written under them, and the sky and vignette onto the canvas. render() changes no simulation state.
//
// Passes 4, 5 and 6 are direct draws (points, transform feedback); after each, the GL state is put back as the
// toolkit expects (gpu-toolkit-webgl2.md §5): no vertex array or transform feedback bound, rasterizer discard off.
import * as C from "./config.js";
import { glslConstants, particleCounts, dustShare } from "./config.js";
import { createView, decodeFrame, FRAME_BYTES, CALM_DRIVE } from "./camera.js";
import { MOTE_FLOATS } from "./motes.js";
import { decodeRow } from "./reference.js";
import COMMON from "./shaders/common.glsl?raw";
import FULLSCREEN from "./shaders/fullscreen.vert.glsl?raw";
import COLUMNS from "./shaders/columns.frag.glsl?raw";
import OCCLUSION from "./shaders/occlusion.frag.glsl?raw";
import SURFACE from "./shaders/surface.frag.glsl?raw";
import UPDATE from "./shaders/particles.update.vert.glsl?raw";
import DRAW from "./shaders/particles.draw.vert.glsl?raw";
import MOTES from "./shaders/motes.vert.glsl?raw";
import SPRITE from "./shaders/sprite.frag.glsl?raw";
import COMPOSITE from "./shaders/composite.frag.glsl?raw";
import PRESENT from "./shaders/present.frag.glsl?raw";
import SPECTRUM from "./shaders/spectrum.frag.glsl?raw";

/** Floats per particle: x, z, age, life, seed (20 bytes, interleaved). */
export const PARTICLE_FLOATS = 5;
const DEBUG_FLOATS = 4; // screen x, screen y, depth step, drawn
const NO_OUTPUT = "out vec4 fragColor;\nvoid main() { fragColor = vec4(0.0); }";
const BLOCKS = { Frame: 0 };

/** The program sources: the constants from config.js, then common.glsl, then the stage (BP §3.2). */
export function programSources() {
  const constants = glslConstants();
  const full = (stage) => `${constants}\n${COMMON}\n${stage}`;
  return {
    columns: { fragment: full(COLUMNS), vertex: FULLSCREEN },
    occlusion: { fragment: full(OCCLUSION), vertex: FULLSCREEN },
    surface: { fragment: full(SURFACE), vertex: FULLSCREEN },
    update: { fragment: NO_OUTPUT, vertex: full(UPDATE) },
    particles: { fragment: full(SPRITE), vertex: full(DRAW) },
    motes: { fragment: full(SPRITE), vertex: full(MOTES) },
    composite: { fragment: full(COMPOSITE), vertex: FULLSCREEN },
    present: { fragment: full(PRESENT), vertex: FULLSCREEN },
    spectrum: { fragment: full(SPECTRUM), vertex: FULLSCREEN },
  };
}

/**
 * @param {object} gpu the toolkit (WebGL 2)
 * @param {object} o
 * @param {number} o.width drawing-buffer width
 * @param {number} o.height drawing-buffer height
 * @param {number} [o.dpr] device-pixel ratio
 * @param {Uint8Array} o.palette the palette lookup (ctx.palette(name))
 * @param {number} [o.seed] the studio seed (uInts.y)
 */
export function createDunesRenderer(gpu, { width, height, dpr = 1, palette, seed = 0 }) {
  const gl = gpu.gl;
  const src = programSources();
  const progs = {
    columns: gpu.program("dunes:columns", src.columns.fragment, { glsl: 300, vertex: src.columns.vertex, attributes: [], uniformBlocks: BLOCKS }),
    occlusion: gpu.program("dunes:occlusion", src.occlusion.fragment, { glsl: 300, vertex: src.occlusion.vertex, attributes: [], uniformBlocks: BLOCKS }),
    surface: gpu.program("dunes:surface", src.surface.fragment, { glsl: 300, vertex: src.surface.vertex, attributes: [], uniformBlocks: BLOCKS }),
    update: gpu.program("dunes:update", src.update.fragment, {
      glsl: 300,
      vertex: src.update.vertex,
      attributes: ["aState", "aSeed"],
      transformFeedback: { varyings: ["vState", "vSeed"], mode: "interleaved" },
      uniformBlocks: BLOCKS,
    }),
    particles: gpu.program("dunes:particles", src.particles.fragment, { glsl: 300, vertex: src.particles.vertex, attributes: ["aState", "aSeed"], uniformBlocks: BLOCKS }),
    motes: gpu.program("dunes:motes", src.motes.fragment, { glsl: 300, vertex: src.motes.vertex, attributes: ["aMote", "aKind"], uniformBlocks: BLOCKS }),
    composite: gpu.program("dunes:composite", src.composite.fragment, { glsl: 300, vertex: src.composite.vertex, attributes: [], uniformBlocks: BLOCKS }),
    present: gpu.program("dunes:present", src.present.fragment, { glsl: 300, vertex: src.present.vertex, attributes: [], uniformBlocks: BLOCKS }),
    spectrum: gpu.program("dunes:spectrum", src.spectrum.fragment, { glsl: 300, vertex: src.spectrum.vertex, attributes: [], uniformBlocks: BLOCKS }),
  };

  let view = createView(width, height, dpr);
  let counts = particleCounts(width, height);
  let paletteTex = gpu.paletteTexture(palette);

  // Resources (§6).
  const S = gpu.target({ w: view.surfW, h: C.STEPS, format: "rgba8" });
  const OCC = gpu.target({ w: view.surfW, h: C.STEPS, format: "rgba8" });
  const SURF = gpu.target({ w: view.surfW, h: view.surfH, format: "rgba8", filter: "linear" });
  const LAYER = gpu.target({ w: width, h: height, format: "rgba8" });
  const SPEC_IN = gpu.target({ w: C.BANDS, h: 1, format: "rgba8" });
  const SPEC = gpu.pair({ w: C.BANDS, h: 1, format: gpu.caps.halfFloatTarget ? "rgba16f" : "rgba8" });
  const specBytes = new Uint8Array(C.BANDS * 4);
  const frameData = new ArrayBuffer(FRAME_BYTES);
  const frameFloats = new Float32Array(frameData);
  const frameBuf = gpu.buffer(new Float32Array(FRAME_BYTES / 4), { dynamic: true });
  let states = null;
  let current = 0;
  let moteData = null;
  let moteBuf = null;
  let debugBuf = null;
  allocate();

  // GL objects that are not toolkit resources: rebuilt after a restore (the toolkit's buffers rebuild themselves,
  // the particle state from zeros, so every particle respawns).
  let vaos = new Map();
  let tf = null;
  let pointMax = 0;
  const forget = () => {
    vaos = new Map();
    tf = null;
    pointMax = 0;
  };
  const stopLost = gpu.onLost(forget);
  const stopRestored = gpu.onRestored(forget);

  let lastDrive = CALM_DRIVE;
  let lastCamera = null;
  let lastMotes = null;

  function allocate() {
    states = [0, 1].map(() => gpu.buffer(new Float32Array(counts.particles * PARTICLE_FLOATS), { dynamic: true }));
    current = 0;
    moteData = new Float32Array(counts.motes * MOTE_FLOATS);
    if (moteBuf) moteBuf.update(moteData);
    else moteBuf = gpu.buffer(moteData, { dynamic: true });
    debugBuf?.dispose();
    debugBuf = null;
  }

  function dropVaos() {
    if (!gpu.isLost()) for (const vao of vaos.values()) gl.deleteVertexArray(vao);
    vaos = new Map();
  }

  /** A vertex array reading `buffer` with the given [size, byte offset] attributes at locations 0, 1, … */
  function vaoFor(buffer, stride, parts) {
    let vao = vaos.get(buffer);
    if (vao) return vao;
    const glBuffer = buffer.glBuffer;
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, glBuffer);
    parts.forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
    });
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    vaos.set(buffer, vao);
    return vao;
  }
  const particleVao = (buffer) => vaoFor(buffer, PARTICLE_FLOATS * 4, [[4, 0], [1, 16]]);
  const moteVao = () => vaoFor(moteBuf, MOTE_FLOATS * 4, [[4, 0], [2, 16]]);

  function pointSizeMax() {
    if (!pointMax) pointMax = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)?.[1] ?? 64;
    return pointMax;
  }

  /** The Frame block (binding 0), from the camera and the drive. */
  function uploadFrame(camera, drive) {
    camera.packFrame(view, drive, seed, frameData);
    frameBuf.update(frameFloats);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, frameBuf.glBuffer);
  }

  /** Records the varyings of `prog` for every particle of the current state into `out`, rasterizer discarded. */
  function feedback(prog, uniforms, input, out) {
    if (!gpu.useProgram(prog, uniforms)) return false;
    const vao = particleVao(input);
    const outGl = out.glBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, null); // the output buffer must be bound nowhere else
    // No framebuffer: nothing is rasterized, and a texture this draw samples (OCC, for the debug capture) must not be
    // attached to the bound framebuffer, which WebGL refuses as a feedback loop even with the rasterizer discarded.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!tf) tf = gl.createTransformFeedback();
    gl.bindVertexArray(vao);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, outGl);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, counts.particles);
    gl.endTransformFeedback();
    // The state rules (gpu-toolkit-webgl2.md §5).
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.bindVertexArray(null);
    return true;
  }

  /** Points into LAYER, added (premultiplied). */
  function points(prog, uniforms, vao, count) {
    if (!count || !gpu.useProgram(prog, uniforms)) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, LAYER.fbo);
    gl.viewport(0, 0, LAYER.w, LAYER.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
  }

  /** Clears a target to transparent black. */
  function clear(t) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  const clearLayer = () => clear(LAYER);

  const particleUniforms = () => ({ uOcc: OCC, uSpec: SPEC.read, uPalette: paletteTex, uPointMax: pointSizeMax() });

  // Passes 5 and 6.
  function drawParticles() {
    // On a small canvas only the first share is drawn (config.js dustShare): spawning is random, so it is a random sample.
    const shown = Math.max(1, Math.round(counts.particles * dustShare(view.width, view.height, view.dpr)));
    points(progs.particles, particleUniforms(), particleVao(states[current]), shown);
  }
  function drawMotes(camera, motes) {
    if (!motes) return;
    motes.project(camera, view, moteData);
    moteBuf.update(moteData);
    points(progs.motes, { uOcc: OCC, uPalette: paletteTex, uPointMax: pointSizeMax() }, moteVao(), Math.min(motes.count, counts.motes));
  }

  const renderer = {
    /** The nine programs (create() builds them all at once, to find out early whether this device can run them). */
    programs: progs,
    get view() {
      return view;
    },
    get counts() {
      return counts;
    },
    /** One fixed step: the Frame block and the band levels, pass 4 (the particles) and the band envelope pass. */
    step(camera, drive) {
      lastDrive = drive;
      if (gpu.isLost()) return;
      uploadFrame(camera, drive);
      const bands = drive.bands;
      for (let i = 0; i < C.BANDS; i++) specBytes[i * 4] = Math.round(255 * Math.min(1, Math.max(0, bands?.[i] ?? 0)));
      gpu.upload(SPEC_IN, specBytes);
      if (feedback(progs.update, {}, states[current], states[1 - current])) current = 1 - current;
      gpu.draw(progs.spectrum, { uSpecIn: SPEC_IN, uSpecPrev: SPEC.read }, SPEC.write);
      SPEC.swap();
    },
    /** Passes 1–8, from the state the last step left. */
    render(camera, motes) {
      lastCamera = camera;
      lastMotes = motes;
      if (gpu.isLost()) return;
      uploadFrame(camera, lastDrive);
      gpu.draw(progs.columns, {}, S);
      gpu.draw(progs.occlusion, { uS: S }, OCC);
      gpu.draw(progs.surface, { uOcc: OCC, uPalette: paletteTex }, SURF);
      clearLayer();
      drawParticles();
      drawMotes(camera, motes);
      gpu.draw(progs.composite, { uSurf: SURF }, LAYER, { blend: "under" });
      gpu.draw(progs.present, { uLayer: LAYER, uPalette: paletteTex }, null);
    },
    /** A new palette: the texture is swapped, nothing recompiles. */
    setPalette(lut) {
      paletteTex = gpu.paletteTexture(lut);
    },
    /** New sizes: S, OCC, SURF and LAYER follow; new particle and mote counts, and new state (every particle respawns). */
    resize(w, h, nextDpr = view.dpr) {
      view = createView(w, h, nextDpr);
      gpu.resize(S, view.surfW, C.STEPS);
      gpu.resize(OCC, view.surfW, C.STEPS);
      gpu.resize(SURF, view.surfW, view.surfH);
      gpu.resize(LAYER, w, h);
      dropVaos();
      states.forEach((b) => b.dispose());
      counts = particleCounts(w, h);
      allocate();
    },
    /** Every particle respawns (the state becomes zeros); the band envelopes start from zero. */
    reset() {
      for (const b of states) b.update(new Float32Array(counts.particles * PARTICLE_FLOATS));
      current = 0;
      lastDrive = CALM_DRIVE;
      if (!gpu.isLost()) {
        gpu.upload(SPEC_IN, specBytes.fill(0));
        clear(SPEC.read);
        clear(SPEC.write);
      }
    },
    destroy() {
      stopLost();
      stopRestored();
      dropVaos();
      if (tf && !gpu.isLost()) gl.deleteTransformFeedback(tf);
      tf = null;
      for (const t of [S, OCC, SURF, LAYER, SPEC_IN]) t.dispose();
      SPEC.dispose();
      states.forEach((b) => b.dispose());
      moteBuf.dispose();
      frameBuf.dispose();
      debugBuf?.dispose();
    },
  };

  if (import.meta.env.MODE !== "production") {
    const decodeRows = (t) => {
      const px = gpu.readback(t, new Uint8Array(t.w * t.h * 4));
      const out = new Float32Array(t.w * t.h);
      for (let i = 0; i < out.length; i++) out[i] = decodeRow(px[i * 4], px[i * 4 + 1]);
      return out;
    };
    const readBuffer = (buffer, length) => {
      const out = new Float32Array(length);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer.glBuffer);
      gl.getBufferSubData(gl.ARRAY_BUFFER, 0, out);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return out;
    };
    let debugProg = null;
    renderer.debug = {
      /** S, decoded to rows in px: index k·sW + c. */
      readColumns: () => decodeRows(S),
      /** OCC, decoded to rows in px: index k·sW + c. */
      readHorizon: () => decodeRows(OCC),
      /** SURF as RGBA8, texel row 0 at the top of the picture; alpha 0 is sky. */
      readSurface: () => ({ w: SURF.w, h: SURF.h, data: gpu.readback(SURF, new Uint8Array(SURF.w * SURF.h * 4)) }),
      /** The Frame block last uploaded. */
      readFrame: () => decodeFrame(frameData),
      /**
       * Every particle's state, and what pass 5 decided for it: particles.draw.vert run once more with transform
       * feedback recording vDebug (screen x, screen y, depth step, drawn).
       */
      readParticles() {
        const n = counts.particles;
        const state = readBuffer(states[current], n * PARTICLE_FLOATS);
        debugProg ??= gpu.program("dunes:particles-debug", NO_OUTPUT, {
          glsl: 300,
          vertex: src.particles.vertex,
          attributes: ["aState", "aSeed"],
          transformFeedback: { varyings: ["vDebug"], mode: "interleaved" },
          uniformBlocks: BLOCKS,
        });
        if (!debugBuf) debugBuf = gpu.buffer(new Float32Array(n * DEBUG_FLOATS), { dynamic: true });
        feedback(debugProg, particleUniforms(), states[current], debugBuf);
        const debug = readBuffer(debugBuf, n * DEBUG_FLOATS);
        return {
          count: n,
          state,
          debug,
          particle(i) {
            const s = i * PARTICLE_FLOATS;
            const d = i * DEBUG_FLOATS;
            return {
              x: state[s],
              z: state[s + 1],
              age: state[s + 2],
              life: state[s + 3],
              seed: state[s + 4],
              screenX: debug[d],
              screenY: debug[d + 1],
              depthStep: debug[d + 2],
              drawn: debug[d + 3] > 0.5,
            };
          },
        };
      },
      /**
       * Replaces every particle's state with `state` (readParticles().state of a renderer of the same size): the GPU
       * tests give one instance another's particles, to compare the same scene under two drives.
       */
      writeParticles(state) {
        if (state.length !== counts.particles * PARTICLE_FLOATS) throw new Error("writeParticles: wrong size");
        states[current].update(Float32Array.from(state));
      },
      /** The particles and motes alone (passes 5–6 into a cleared LAYER), then the picture is drawn again. */
      readLayer() {
        if (gpu.isLost() || !lastCamera) return null;
        uploadFrame(lastCamera, lastDrive);
        clearLayer();
        drawParticles();
        drawMotes(lastCamera, lastMotes);
        const data = gpu.readback(LAYER, new Uint8Array(LAYER.w * LAYER.h * 4));
        renderer.render(lastCamera, lastMotes);
        return { w: LAYER.w, h: LAYER.h, data };
      },
    };
  }
  return renderer;
}
