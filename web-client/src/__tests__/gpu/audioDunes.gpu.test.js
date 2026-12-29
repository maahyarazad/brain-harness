// The audio-reactive dunes on a real WebGL 2 implementation (specs/006-sync-audio-visual/contracts/
// audio-dunes-module.md §15; task T133): 320 × 240, seed 1, the demonstration drive, and a stub session for the
// full-drive checks. The passes are compared with the CPU reference (reference.js), as the blueprint compares the
// GPU version with its CPU version (BP §8, §9).
import { afterAll, afterEach, describe, expect, test } from "vitest";
import dunes from "../../studio/visualizations/audioDunes/index.js";
import { createDunesInstance } from "../../studio/visualizations/audioDunes/instance.js";
import { createDunesRenderer } from "../../studio/visualizations/audioDunes/renderer.js";
import * as C from "../../studio/visualizations/audioDunes/config.js";
import { columnRows, horizon, surfaceStep, grainHop, isBassGrain } from "../../studio/visualizations/audioDunes/reference.js";
import { createAudioController } from "../../studio/audio/audioController.js";
import { openGpu } from "../../studio/visualizations/_shared/gpu/index.js";
import { createModuleContext } from "../../studio/core/moduleContext.js";
import { DARK_DUNE_OPTIONS } from "../../studio/core/palettes.js";
import { configFor, makeCanvas, runGpu } from "./gpuHarness.js";

const W = 320;
const H = 240;
const LONG = { timeout: 300000 };
let live = [];
const notes = [];

/** A loud voice: every level 1 (the visualization reacts to voice only). */
const loud = (o = {}) => ({ timestamp: 0, spectrum: new Array(32).fill(1), bass: 1, mid: 1, treble: 1, power: 1, centroid: 3000, onset: false, voice: 1, voiceActive: true, voiceOnset: false, ...o });

function stubSessionFactory() {
  const state = { queue: [] };
  const factory = (opts) => ({
    kind: opts.kind,
    label: "fixture",
    state: "playing",
    latencyMs: 0,
    framesPerSecond: 86,
    start() {},
    stop() {
      this.state = "stopped";
    },
    pause() {},
    play() {},
    retry() {},
    takeDue: () => state.queue.splice(0),
    requests: { sent: 0, received: 0, waiting: 0, dropped: 0 },
    store: null,
  });
  return { factory, state };
}

/**
 * The dunes at 320 × 240, seed 1. By default the module itself through runGpu, with the demonstration drive; with
 * `stub`, an instance whose microphone is a stub session fed by the test (no demonstration).
 */
function start({ stub = false, values = {}, size: [w, h] = [W, H] } = {}) {
  const cfg = configFor(dunes, null, 1, { demo: !stub, ...values });
  let inst;
  let canvas;
  let handle;
  let queue = null;
  if (!stub) {
    ({ inst, canvas, handle } = runGpu(dunes, cfg, { steps: 0, size: [W, H] }));
  } else {
    canvas = makeCanvas(w, h);
    handle = createModuleContext({ seed: 1, dpr: 1 });
    const gpu = openGpu(canvas, { need: ["webgl2"], ctx: handle.ctx });
    expect(gpu, "this browser offers WebGL 2").toBeTruthy();
    const renderer = createDunesRenderer(gpu, { width: w, height: h, dpr: 1, palette: handle.ctx.palette(cfg.values.palette), seed: 1 });
    const { factory, state } = stubSessionFactory();
    const deps = { AudioContext: class {}, AudioWorkletNode: class {}, WebSocket: class {} };
    const controller = createAudioController({ ctx: handle.ctx, deps, createSession: factory });
    inst = createDunesInstance({ config: cfg, ctx: handle.ctx, renderer, controller, gpu });
    inst.action("mic");
    queue = state.queue;
  }
  expect(inst.unsupported, "the dunes run on this browser").toBeFalsy();
  live.push({ inst, handle });
  const dbg = inst.__debug;
  /** One animation frame: the frames due now, a step, a render. */
  const frame = (frames = []) => {
    queue?.push(...frames);
    inst.step();
    inst.render();
  };
  const run = (n, frames = () => []) => {
    for (let i = 0; i < n; i++) frame(frames(i));
  };
  return { canvas, inst, dbg, gl: dbg.gpu.gl, frame, run, cfg, handle };
}

afterEach(() => {
  for (const { inst, handle } of live) {
    inst.destroy();
    handle.dispose();
  }
  live = [];
});

afterAll(() => {
  if (notes.length) console.log(`[audioDunes] ${notes.join("; ")}`);
});

/** The CPU reference's frame for what the GPU just drew: the camera's Frame values in double precision. */
function referenceFrame(d) {
  const view = d.renderer.readFrame(); // float32 copy, for the sizes
  const v = { width: view.uView[0], height: view.uView[1], focal: view.uView[2], horizon: view.uView[3], cx: view.uCam[0], tanHalf: view.uCam[2], dpr: view.uCam[3], surfW: view.uDelta[2], surfH: view.uDelta[3] };
  return { values: d.camera.frameValues(v, d.drive, 1), view: v };
}

const sum = (a) => a.reduce((s, x) => s + x, 0);
function layerAlpha(d) {
  const { data } = d.renderer.readLayer();
  let total = 0;
  for (let i = 3; i < data.length; i += 4) total += data[i];
  return total / 255;
}
function readCanvas(gl) {
  const px = new Uint8Array(W * H * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px; // row 0 is the bottom of the picture
}
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const nextEvent = (target, type) => new Promise((resolve) => target.addEventListener(type, resolve, { once: true }));

describe("the voxel-space passes against the CPU reference", () => {
  test("1. columns and horizon match reference.js within 0.25 px (columns 0, 20, 40, 79; steps 0 and 120)", () => {
    const t = start();
    t.run(60);
    const S = t.dbg.renderer.readColumns();
    const OCC = t.dbg.renderer.readHorizon();
    const { values, view } = referenceFrame(t.dbg);
    expect(view.surfW).toBe(80);
    const first = values.uAnim[2];
    let worst = 0;
    for (const c of [0, 20, 40, 79]) {
      const rows = columnRows(C, values, c);
      const occ = horizon(rows, first);
      for (const k of [0, 120]) {
        const want = Math.min(C.ROW_MAX, Math.max(-C.ROW_OFFSET, rows[k]));
        worst = Math.max(worst, Math.abs(S[k * 80 + c] - want), Math.abs(OCC[k * 80 + c] - occ[k]));
        expect(Math.abs(S[k * 80 + c] - want), `S(${c}, ${k})`).toBeLessThanOrEqual(0.25);
        expect(Math.abs(OCC[k * 80 + c] - occ[k]), `OCC(${c}, ${k})`).toBeLessThanOrEqual(0.25);
      }
    }
    notes.push(`first useful step ${first}, worst |GPU − CPU| row ${worst.toFixed(4)} px`);
  });

  test("2. the surface's sky and terrain agree with reference.surfaceStep, allowing one texel at the boundary", () => {
    const t = start();
    t.run(90);
    const surf = t.dbg.renderer.readSurface();
    const { values } = referenceFrame(t.dbg);
    const first = values.uAnim[2];
    let off = 0;
    let terrain = 0;
    for (const c of [0, 20, 40, 79]) {
      const occ = horizon(columnRows(C, values, c), first);
      const refSky = [];
      for (let i = 0; i < surf.h; i++) refSky.push(surfaceStep(occ, (i + 0.5) * C.CELL, Math.min(first, C.STEPS)) < 0);
      for (let i = 0; i < surf.h; i++) {
        const gpuSky = surf.data[(i * surf.w + c) * 4 + 3] === 0;
        if (!gpuSky) terrain++;
        if (gpuSky === refSky[i]) continue;
        off++;
        const nearBoundary = refSky[i - 1] !== refSky[i] || refSky[i + 1] !== refSky[i];
        expect(nearBoundary, `column ${c}, texel ${i}`).toBe(true);
      }
    }
    expect(terrain).toBeGreaterThan(0);
    notes.push(`surface: ${off} boundary texels differ`);
  });

  test("3. no drawn particle lies more than 1.2 px below the horizon at its column and step, and some are hidden", () => {
    const t = start();
    t.run(120);
    const OCC = t.dbg.renderer.readHorizon();
    const p = t.dbg.renderer.readParticles();
    let drawn = 0;
    let hidden = 0;
    for (let i = 0; i < p.count; i++) {
      const q = p.particle(i);
      const onScreen = q.screenX >= 0 && q.screenX < W && q.screenY >= 0 && q.screenY < H;
      if (q.drawn) {
        drawn++;
        const col = Math.floor(q.screenX / C.CELL);
        expect(q.screenY, `particle ${i}`).toBeLessThanOrEqual(OCC[q.depthStep * 80 + col] + C.HIDE_TOLERANCE_PX + 1e-3);
      } else if (onScreen && q.life > 0) hidden++;
    }
    expect(drawn).toBeGreaterThan(1000);
    expect(hidden).toBeGreaterThan(0);
    notes.push(`${p.count} particles: ${drawn} in view and not hidden, ${hidden} on screen but hidden behind a nearer dune`);
  });
});

describe("the voice", () => {
  test("4. after 600 steps at full drive, the particle state has no NaN and no infinity", LONG, () => {
    const t = start({ stub: true });
    t.run(600, (i) => [loud({ voiceOnset: i % 30 === 0 })]);
    expect(t.dbg.drive.voiced).toBe(true);
    const { state, count } = t.dbg.renderer.readParticles();
    expect(state.length).toBe(count * 5);
    let bad = 0;
    for (const x of state) if (!Number.isFinite(x)) bad++;
    expect(bad).toBe(0);
    expect(t.gl.getError()).toBe(t.gl.NO_ERROR);
  });

  test("5. the sand answers within 6 steps of a loud start, and lies still again 2 s after the voice stops", LONG, () => {
    const t = start({ stub: true });
    const ref = start({ stub: true });
    t.run(180);
    ref.run(180);
    const offRest = () => {
      const a = t.dbg.renderer.readParticles();
      const b = ref.dbg.renderer.readParticles();
      let can = 0;
      let off = 0;
      for (let i = 0; i < a.count; i++) {
        const p = a.particle(i);
        if (!(p.life > 0) || grainHop(p.z, p.seed, p.age, isBassGrain(i), [1, 1, 1]) < 0.02) continue;
        can++;
        if (b.particle(i).screenY - p.screenY > 0.1) off++;
      }
      return off / can;
    };
    expect(offRest()).toBe(0);
    t.run(6, (i) => [loud({ voiceOnset: i === 0 })]);
    ref.run(6);
    const answered = offRest();
    t.run(54, () => [loud()]);
    t.run(120); // 2 s of silence
    ref.run(174);
    // Sound never decides where a grain is, so the silent instance has the same grains: only the hops can differ.
    const after = layerAlpha(t.dbg) / layerAlpha(ref.dbg);
    notes.push(`6 steps after a loud start ${(100 * answered).toFixed(0)}% of the grains that can move have; 2 s after the voice the dust is ×${after.toFixed(3)} the silent one`);
    expect(answered).toBeGreaterThan(0.3);
    expect(Math.abs(after - 1)).toBeLessThanOrEqual(0.05);
  });

  test("11. bass, middle and treble each move their own sand, as grainHop says, and no grain restarts because of sound", LONG, () => {
    const only = (range) => [loud({ bass: 0, mid: 0, treble: 0, [range]: 1 })];
    const silent = start({ stub: true });
    silent.run(120);
    const calm = silent.dbg.renderer.readParticles();
    ["bass", "mid", "treble"].forEach((range, r) => {
      const t = start({ stub: true });
      t.run(120, () => only(range));
      const p = t.dbg.renderer.readParticles();
      expect(p.state.reduce((n, v, i) => n + (v !== calm.state[i] ? 1 : 0), 0), `${range}: particle state`).toBe(0);
      const levels = [0, 0, 0];
      levels[r] = t.dbg.drive[range];
      expect(levels[r]).toBeGreaterThan(0.9);
      const focal = t.dbg.renderer.readFrame().uView[2];
      let moved = 0;
      let agree = 0;
      for (let i = 0; i < p.count; i++) {
        const g = p.particle(i);
        const up = calm.particle(i).screenY - g.screenY;
        const hop = grainHop(g.z, g.seed, g.age, isBassGrain(i), levels);
        if (hop === 0) expect(Math.abs(up), `${range}: grain ${i} at ${g.z}`).toBeLessThan(1e-3);
        if (up < 0.05) continue;
        moved++;
        if (Math.abs(up - (hop * focal) / g.z) < 1) agree++;
      }
      notes.push(`${range} moves ${moved} of ${p.count}`);
      expect(moved).toBeGreaterThan(range === "bass" ? 150 : 1000);
      if (range === "bass") expect(moved).toBeLessThanOrEqual(Math.ceil(p.count / C.BASS_EVERY));
      expect(agree / moved).toBeGreaterThan(0.99);
    });
  });

  test("12. at 1920 × 1080, 1,000 of the 110,000 grains follow the bass, in the closest sand in view", LONG, () => {
    const t = start({ stub: true, size: [1920, 1080] });
    let done = 0;
    for (const until of [300, 1200]) {
      for (; done < until; done++) t.inst.step();
      t.inst.render();
      const p = t.dbg.renderer.readParticles();
      expect(p.count).toBe(110000);
      const all = [];
      const bass = [];
      for (let i = 0; i < p.count; i++) {
        const g = p.particle(i);
        if (g.drawn) (isBassGrain(i) ? bass : all).push(g.z);
      }
      const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
      notes.push(`step ${until}: ${bass.length} bass grains in view, median distance ${median(bass).toFixed(1)} against ${median(all).toFixed(1)}`);
      expect(bass.length).toBeGreaterThan(600);
      expect(bass.length).toBeLessThanOrEqual(1000);
      expect(median(bass)).toBeLessThan(0.9 * median(all));
    }
  });
});

describe("the landscape is a dark, steady background (specs/007 FR-011 to FR-014)", () => {
  test("9. a loud run and a silent run draw the same terrain, byte for byte, while the dust differs", LONG, () => {
    const a = start({ stub: true });
    const b = start({ stub: true });
    let done = 0;
    for (const until of [1, 30, 120, 300]) {
      a.run(until - done, (i) => [loud({ voiceOnset: (done + i) % 30 === 0 })]);
      b.run(until - done);
      done = until;
      const diff = (x, y) => x.reduce((n, v, i) => n + (v !== y[i] ? 1 : 0), 0);
      expect(diff(a.dbg.renderer.readColumns(), b.dbg.renderer.readColumns()), `columns at step ${until}`).toBe(0);
      expect(diff(a.dbg.renderer.readSurface().data, b.dbg.renderer.readSurface().data), `surface at step ${until}`).toBe(0);
      if (until === 120) {
        const pa = a.dbg.renderer.readParticles();
        const pb = b.dbg.renderer.readParticles();
        let moved = 0;
        for (let i = 0; i < pa.count; i++) if (Math.abs(pa.particle(i).screenY - pb.particle(i).screenY) > 0.1) moved++;
        expect(moved).toBeGreaterThan(1000);
      }
    }
  });

  test("10. with every palette offered, silent and loud, no sky or sand is brighter than a luma of 70", LONG, () => {
    const luma = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    expect(dunes.knobs[0].options).toEqual(DARK_DUNE_OPTIONS);
    for (const { value } of dunes.knobs[0].options) {
      const t = start({ stub: true, values: { palette: value } });
      let brightest = 0;
      for (const frames of [() => [], (i) => [loud({ voiceOnset: i % 20 === 0 })]]) {
        t.run(40, frames);
        const { data } = t.dbg.renderer.readSurface();
        for (let i = 0; i < data.length; i += 4) if (data[i + 3]) brightest = Math.max(brightest, luma(data, i));
      }
      const lut = t.handle.ctx.palette(value);
      for (let i = Math.floor(255 * C.PAL_SKY_TOP); i <= Math.ceil(255 * C.PAL_SKY_HORIZON); i++) brightest = Math.max(brightest, luma(lut, i * 3));
      notes.push(`${value}: brightest sky or sand ${brightest.toFixed(0)}`);
      expect(brightest).toBeGreaterThan(5);
      expect(brightest, value).toBeLessThanOrEqual(70);
    }
  });
});

describe("the picture", () => {
  test("6. the canvas is opaque, its corners are darker than its centre, and the top row is the palette's sky under the vignette", () => {
    const t = start();
    t.run(60);
    const px = readCanvas(t.gl);
    for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) throw new Error(`pixel ${(i - 3) / 4} is not opaque: ${px[i]}`);
    const lum = (x, y) => {
      const i = ((H - 1 - y) * W + x) * 4; // y from the top
      return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    };
    const patch = (x0, y0) => {
      let s = 0;
      for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) s += lum(x, y);
      return s / 64;
    };
    const corners = [patch(0, 0), patch(W - 8, 0), patch(0, H - 8), patch(W - 8, H - 8)];
    const centre = patch(W / 2 - 4, H / 2 - 4);
    expect(sum(corners) / 4).toBeLessThan(centre);
    // The top row: the sky at row 0.5, under the vignette (present.frag.glsl), wherever no dust covers it.
    const layer = t.dbg.renderer.readLayer().data;
    const lut = t.handle.ctx.palette("dusk");
    const pal = (u) => {
      const v = Math.min(1, Math.max(0, u)) * 255;
      const i0 = Math.floor(v);
      const i1 = Math.min(255, i0 + 1);
      const f = v - i0;
      return [0, 1, 2].map((ch) => ((1 - f) * lut[i0 * 3 + ch] + f * lut[i1 * 3 + ch]) / 255);
    };
    const top = pal(C.PAL_SKY_TOP);
    const hor = pal(C.PAL_SKY_HORIZON);
    const horizonRow = C.HORIZON_FRAC * H;
    const smooth = (a, b, x) => {
      const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    let checked = 0;
    for (let x = 0; x < W; x++) {
      if (layer[((H - 1) * W + x) * 4 + 3] !== 0) continue; // dust or a mote is there
      const s = 0.5 / horizonRow;
      const aspect = W / H;
      const qx = ((x + 0.5) / W - 0.5) * aspect;
      const qy = (H - 0.5) / H - 0.5;
      const r = Math.hypot(qx, qy) / Math.hypot(0.5 * aspect, 0.5);
      const v = 1 - C.VIGNETTE_STRENGTH * smooth(C.VIGNETTE_INNER, 1, r);
      const i = ((H - 1) * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const want = 255 * ((1 - s) * top[ch] + s * hor[ch]) * v;
        expect(Math.abs(px[i + ch] - want), `top row x=${x} channel ${ch}`).toBeLessThanOrEqual(3);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(W * 0.9);
  });

  test("7. after the context is lost and restored, render() draws again with no GL error", async () => {
    const t = start();
    t.run(30);
    const ext = t.gl.getExtension("WEBGL_lose_context");
    const lost = nextEvent(t.canvas, "webglcontextlost");
    ext.loseContext();
    await lost;
    await settle();
    expect(() => t.run(3)).not.toThrow(); // calls while lost are harmless
    const restored = nextEvent(t.canvas, "webglcontextrestored");
    ext.restoreContext();
    await restored;
    await settle(50);
    t.run(5);
    const px = readCanvas(t.gl);
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 0) lit++;
    expect(lit).toBeGreaterThan(W * H * 0.9);
    expect(t.gl.getError()).toBe(t.gl.NO_ERROR);
    const p = t.dbg.renderer.readParticles();
    expect(p.debug.some((x, i) => i % 4 === 3 && x > 0.5)).toBe(true); // the particles came back
  });

  test("8. after step() and render(), a plain toolkit draw() in the same context gives the expected pixels", () => {
    const t = start();
    const gpu = t.dbg.gpu;
    const target = gpu.target({ w: 4, h: 4 });
    const solid = gpu.program("dunes-test:solid", "uniform vec4 uColor;\nvoid main() { gl_FragColor = uColor; }");
    const draw = () => {
      gpu.draw(solid, { uColor: [0.2, 0.4, 0.6, 1] }, target, { clear: [0, 0, 0, 0] });
      return Array.from(gpu.readback(target, new Uint8Array(64)).slice(20, 24));
    };
    const before = draw();
    expect(before).toEqual([51, 102, 153, 255]);
    t.run(3);
    expect(draw()).toEqual(before);
    expect(t.gl.getError()).toBe(t.gl.NO_ERROR);
    // The state rules after the direct draws (gpu-toolkit-webgl2.md §5).
    const gl = t.gl;
    t.frame();
    expect(gl.getParameter(gl.VERTEX_ARRAY_BINDING)).toBeNull();
    expect(gl.isEnabled(gl.RASTERIZER_DISCARD)).toBe(false);
    expect(gl.getParameter(gl.TRANSFORM_FEEDBACK_BINDING)).toBeNull();
    expect(gl.getIndexedParameter(gl.TRANSFORM_FEEDBACK_BUFFER_BINDING, 0)).toBeNull();
    expect(gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING)).toBeNull();
    expect(gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING)).toBeNull();
    for (let i = 1; i < 4; i++) {
      expect(gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED)).toBe(false);
      expect(gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_DIVISOR)).toBe(0);
    }
  });
});
