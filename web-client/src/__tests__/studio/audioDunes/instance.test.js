// The audio-reactive dunes instance with a fake renderer and the real controller over a fake session
// (specs/006-sync-audio-visual/contracts/audio-dunes-module.md §2, §8, §14; task T131; revised 2026-12-13, task T165:
// the server analyses again, so there is nothing to pump). The session, actions, messages and panels are the
// controller's (audioController.test.js); this file keeps what is the dunes'.
import { afterEach, describe, expect, test, vi } from "vitest";
import { createDunesInstance } from "../../../studio/visualizations/audioDunes/instance.js";
import dunes, { createDunesUnsupported, UNSUPPORTED_TEXT } from "../../../studio/visualizations/audioDunes/index.js";
import { createView } from "../../../studio/visualizations/audioDunes/camera.js";
import * as C from "../../../studio/visualizations/audioDunes/config.js";
import { createAudioController, SOURCE_TITLE, CONNECTION_TITLE } from "../../../studio/audio/audioController.js";
import { paletteLut, DARK_DUNE_OPTIONS } from "../../../studio/core/palettes.js";
import { createRng } from "../../../studio/core/rng.js";
import fluid from "../../../studio/visualizations/audioFluid/index.js";
import { validateConfig } from "../../../studio/core/knobs.js";

const VALUES = { palette: "dusk", demo: false };
const sound = (o = {}) => ({ timestamp: 0, spectrum: Array(32).fill(0.6), bass: 0.8, mid: 0.8, treble: 0.5, power: 0.8, centroid: 1000, onset: false, soundActive: true, soundOnset: false, ...o });

function fakeRenderer() {
  return {
    counts: C.particleCounts(320, 240),
    view: createView(320, 240),
    step: vi.fn(),
    render: vi.fn(),
    setPalette: vi.fn(),
    resize: vi.fn(function (w, h, dpr) {
      this.view = createView(w, h, dpr);
      this.counts = C.particleCounts(w, h);
    }),
    reset: vi.fn(),
    destroy: vi.fn(),
    debug: {},
  };
}

function setup({ values = {} } = {}) {
  const sessions = [];
  const createSession = vi.fn((opts) => {
    const s = {
      opts,
      kind: opts.kind,
      label: "Microphone",
      state: "playing",
      queue: [],
      latencyMs: 40,
      framesPerSecond: 86,
      requests: { sent: 12, received: 10, waiting: 2, dropped: 0 },
      store: null,
      start: vi.fn(),
      stop: vi.fn(function () {
        this.state = "stopped";
      }),
      pause: vi.fn(),
      play: vi.fn(),
      retry: vi.fn(),
      takeDue: vi.fn(function () {
        return this.queue.splice(0);
      }),
    };
    sessions.push(s);
    return s;
  });
  const ctx = {
    rng: createRng(1),
    dpr: 1,
    palette: vi.fn(paletteLut),
    reportStats: vi.fn(),
    reportDetails: vi.fn(),
    reportNotice: vi.fn(),
    showMessage: vi.fn(),
    clearMessage: vi.fn(),
    requestPlay: vi.fn(),
    requestRestart: vi.fn(),
  };
  const deps = { AudioContext: class {}, AudioWorkletNode: class {}, WebSocket: class {} };
  const controller = createAudioController({ ctx, deps, createSession });
  const renderer = fakeRenderer();
  const gpu = { dispose: vi.fn() };
  const inst = createDunesInstance({ config: { values: { ...VALUES, ...values }, seed: 1 }, ctx, renderer, controller, gpu });
  return { inst, renderer, ctx, sessions, createSession, controller, gpu };
}

afterEach(() => vi.restoreAllMocks());

/** One animation frame: due frames are taken in step(), render() ends the frame. */
const frame = (inst) => {
  inst.step();
  inst.render();
};
const lastDrive = (renderer) => renderer.step.mock.calls.at(-1)[1];

describe("no source", () => {
  test("creating starts no audio, and the flight is calm: the renderer steps with the calm drive", () => {
    const { inst, renderer, createSession } = setup();
    expect(createSession).not.toHaveBeenCalled();
    for (let i = 0; i < 120; i++) frame(inst);
    expect(renderer.step).toHaveBeenCalledTimes(120);
    expect(renderer.render).toHaveBeenCalledTimes(120);
    const d = lastDrive(renderer);
    expect(d).toMatchObject({ bass: 0, mid: 0, treble: 0, sounding: false });
    expect(createSession).not.toHaveBeenCalled();
  });

  test("the camera and the motes reach the renderer, and the camera flies on along +z", () => {
    const { inst, renderer } = setup();
    frame(inst);
    const [camera, drive] = renderer.step.mock.calls[0];
    const z0 = camera.z;
    for (let i = 0; i < 60; i++) frame(inst);
    expect(camera.z).toBeGreaterThan(z0);
    expect(renderer.render.mock.calls.at(-1)[0]).toBe(camera);
    expect(renderer.render.mock.calls.at(-1)[1].count).toBe(renderer.counts.motes);
    expect(drive.bands).toHaveLength(32);
  });

  test("the demonstration drive runs only with the hidden demo value on and no source", () => {
    const off = setup();
    for (let i = 0; i < 120; i++) frame(off.inst);
    expect(off.renderer.step.mock.calls.some(([, d]) => d.sounding)).toBe(false);

    const on = setup({ values: { demo: true } });
    for (let i = 0; i < 120; i++) frame(on.inst);
    const drives = on.renderer.step.mock.calls.map(([, d]) => d);
    expect(drives.some((d) => d.sounding)).toBe(true);
    for (const f of ["bass", "mid"]) expect(Math.max(...drives.map((d) => d[f])), f).toBeGreaterThan(0.3);
    expect(on.createSession).not.toHaveBeenCalled();

    // With a source, its frames are used and not the demonstration's.
    on.inst.action("mic");
    on.renderer.step.mockClear();
    for (let i = 0; i < 180; i++) frame(on.inst); // the source says nothing
    expect(lastDrive(on.renderer)).toMatchObject({ sounding: false });
    expect(lastDrive(on.renderer).mid).toBeLessThan(0.02);
  });
});

describe("the microphone", () => {
  test("frames are taken once per animation frame", () => {
    const { inst, sessions } = setup();
    inst.action("mic");
    const s = sessions[0];
    s.queue.push(sound({ soundOnset: true }));
    inst.step();
    inst.step(); // a second step in the same animation frame (speed 2×)
    expect(s.takeDue).toHaveBeenCalledTimes(1);
    inst.render();
    inst.step();
    expect(s.takeDue).toHaveBeenCalledTimes(2);
  });

  test("frames that are due wait for the next step: a frame with no step (speed below 1×) takes none", () => {
    const { inst, sessions } = setup();
    inst.action("mic");
    sessions[0].queue.push(sound({ soundOnset: true }));
    inst.render();
    inst.render();
    expect(sessions[0].takeDue).not.toHaveBeenCalled();
    inst.step();
    expect(sessions[0].takeDue).toHaveBeenCalledTimes(1);
  });

  test("sound drives the dust and not the landscape; the room's noise, however loud, leaves both calm", () => {
    const { inst, sessions, renderer } = setup();
    inst.action("mic");
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(sound({ soundActive: false, onset: i % 10 === 0, power: 0.95 }));
      frame(inst);
    }
    expect(lastDrive(renderer)).toMatchObject({ bass: 0, mid: 0, treble: 0, sounding: false });
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(sound({ soundOnset: i % 20 === 0 }));
      frame(inst);
    }
    const d = lastDrive(renderer);
    expect(d.sounding).toBe(true);
    expect(d.mid).toBeGreaterThan(0.5);
    const quiet = setup();
    for (let i = 0; i < 120; i++) frame(quiet.inst);
    expect(renderer.step.mock.calls.at(-1)[0].snapshot()).toEqual(quiet.renderer.step.mock.calls.at(-1)[0].snapshot());
  });

  test("actions are delegated: Microphone, Stop and Pause/Play reach the session", () => {
    const { inst, sessions, createSession } = setup();
    inst.action("mic");
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(sessions[0].kind).toBe("mic");
    inst.setPlaying(false);
    inst.setPlaying(true);
    expect(sessions[0].pause).toHaveBeenCalledTimes(1);
    expect(sessions[0].play).toHaveBeenCalledTimes(1);
    inst.action("stop");
    expect(sessions[0].stop).toHaveBeenCalled();
  });

  test("keys m, s and d run their actions; other keys and pointer events are not taken", () => {
    const { inst, sessions } = setup();
    expect(inst.pointer({ type: "key", key: "m" })).toBe(true);
    expect(sessions.at(-1).kind).toBe("mic");
    expect(inst.pointer({ type: "key", key: "S" })).toBe(true);
    expect(sessions.at(-1).stop).toHaveBeenCalled();
    expect(inst.pointer({ type: "key", key: "d" })).toBe(true);
    expect(inst.pointer({ type: "key", key: "f" })).toBe(false);
    expect(inst.pointer({ type: "down", x: 1, y: 2 })).toBe(false);
    expect(inst.pointer({ type: "move", x: 3, y: 4 })).toBe(false);
  });

  test("reset leaves the session alone and starts the flight again", () => {
    const { inst, sessions, createSession, renderer } = setup();
    inst.action("mic");
    frame(inst);
    const camera = renderer.step.mock.calls[0][0];
    const start = { x: camera.x, z: camera.z };
    for (let i = 0; i < 100; i++) {
      sessions[0].queue.push(sound());
      frame(inst);
    }
    inst.reset();
    expect(renderer.reset).toHaveBeenCalledTimes(1);
    expect(sessions[0].stop).not.toHaveBeenCalled();
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(camera.step).toBe(0);
    camera.advance(); // the first step of the start
    expect(camera.x).toBe(start.x);
    expect(camera.z).toBeCloseTo(start.z, 12);
  });

  test("destroy stops the session and releases the renderer and the graphics context", () => {
    const { inst, sessions, renderer, gpu } = setup();
    inst.action("mic");
    inst.destroy();
    expect(sessions[0].stop).toHaveBeenCalled();
    expect(renderer.destroy).toHaveBeenCalledTimes(1);
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
    inst.destroy();
    expect(renderer.destroy).toHaveBeenCalledTimes(1);
  });

  test("the panels are the Microphone and WebSocket panels, about twice a second", () => {
    const { inst, ctx } = setup();
    inst.action("mic");
    ctx.reportDetails.mockClear();
    for (let i = 0; i < 60; i++) frame(inst);
    const titles = ctx.reportDetails.mock.calls.map(([d]) => d.title);
    expect(titles.filter((t) => t === SOURCE_TITLE)).toHaveLength(2);
    expect(titles.filter((t) => t === CONNECTION_TITLE)).toHaveLength(2);
    const ws = ctx.reportDetails.mock.calls.filter(([d]) => d.title === CONNECTION_TITLE).at(-1)[0].stats;
    expect(ws).toMatchObject({ connection: "open", requestsSent: 12, responsesReceived: 10, waiting: 2 });
  });

  test("the unrecovered loss of the graphics context restarts without the graphics card", () => {
    const { inst, ctx } = setup();
    inst.handleUnrecovered();
    expect(ctx.requestRestart).toHaveBeenCalledWith({ forceProcessor: true });
  });
});

describe("settings", () => {
  test("a new palette goes to the renderer, live, without touching the session", () => {
    const { inst, renderer, sessions, createSession, ctx } = setup();
    inst.action("mic");
    inst.update({ values: { ...VALUES, palette: "viridis" }, seed: 1 }, ["palette"]);
    expect(ctx.palette).toHaveBeenLastCalledWith("viridis");
    expect(renderer.setPalette).toHaveBeenCalledTimes(1);
    expect(renderer.setPalette.mock.calls[0][0]).toBe(paletteLut("viridis"));
    expect(sessions[0].stop).not.toHaveBeenCalled();
    expect(createSession).toHaveBeenCalledTimes(1);
    inst.update({ values: { ...VALUES, palette: "viridis", demo: true }, seed: 1 }, ["demo"]);
    expect(renderer.setPalette).toHaveBeenCalledTimes(1);
  });

  test("resize goes to the renderer, and the motes follow the new count", () => {
    const { inst, renderer, ctx } = setup();
    ctx.dpr = 2;
    inst.resize(1920, 1080);
    expect(renderer.resize).toHaveBeenCalledWith(1920, 1080, 2);
    frame(inst);
    expect(renderer.render.mock.calls.at(-1)[1].count).toBe(C.particleCounts(1920, 1080).motes);
    inst.setQuality("low"); // there is no Quality choice: nothing happens
  });
});

describe("the module", () => {
  test("declares the fluid's actions, the dark palettes only with dusk first, a hidden demo value, and no quality, sweep or presets", () => {
    expect(dunes.id).toBe("audio-dunes");
    expect(dunes.name).toBe("Audio-reactive dunes");
    expect(dunes.actions).toEqual(fluid.actions);
    expect(dunes.knobs.map((k) => k.key)).toEqual(["palette", "demo"]);
    const palette = dunes.knobs[0];
    expect(palette.default).toBe("dusk");
    expect(palette.options).toEqual(DARK_DUNE_OPTIONS);
    expect(palette.options[0].value).toBe("dusk");
    expect(dunes.knobs[1]).toMatchObject({ type: "toggle", default: false, hidden: true });
    expect(dunes.presets).toEqual([]);
    expect(dunes.quality).toBeUndefined();
    expect(dunes.sweep).toBeUndefined();
    expect(dunes).toMatchObject({ animated: true, random: false, interactive: true, multiTouch: false, stepsPerFrame: 1 });
    expect(dunes.thumbnail).toEqual({ values: { demo: true }, steps: 240 });
  });

  test("an old link with a palette no longer offered opens with dusk, reported as replaced; an old dusk link still works", () => {
    const old = validateConfig(dunes, { values: { palette: "cyberpunk" } });
    expect(old.config.values.palette).toBe("dusk");
    expect(old.replaced).toEqual([{ key: "palette", given: "cyberpunk", used: "dusk" }]);
    expect(validateConfig(dunes, { values: { palette: "dusk" } }).replaced).toEqual([]);
  });

  test("the visitor-facing texts say the sound goes to this site's server, where FFTW analyses it (2026-12-13)", async () => {
    const { CATALOG } = await import("../../../studio/catalog.js");
    const entry = CATALOG.find((e) => e.id === "audio-dunes");
    const { LISTENING } = await import("../../../studio/wiki/shared.js");
    const explained = LISTENING.flat().join(" ");
    for (const text of [explained, entry.summary]) {
      expect(text).toMatch(/server/);
      expect(text).toMatch(/FFTW/);
      // The dust is still drawn on the graphics card; the sound is no longer analysed there.
      expect(text).not.toMatch(/analysed on your graphics card|on your graphics card when it can/);
    }
    expect(explained).toMatch(/nothing is stored there/);
    expect(explained).not.toMatch(/nothing is sent/);
  });

  test("without WebGL 2 (jsdom), create() gives the unsupported instance: a message, no actions, no audio", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 48;
    const ctx = { palette: paletteLut, showMessage: vi.fn(), clearMessage: vi.fn(), dpr: 1, rng: createRng(1) };
    const inst = dunes.create(canvas, { values: { ...VALUES }, seed: 1 }, ctx);
    expect(inst.unsupported).toBe(true);
    // "soft": the still sky stays visible around the text (FR-044).
    expect(ctx.showMessage).toHaveBeenCalledWith({ text: UNSUPPORTED_TEXT, backdrop: "soft" });
    expect(inst.action("mic")).toBeUndefined();
    expect(inst.pointer({ type: "key", key: "m" })).toBe(false);
    for (const m of ["step", "render", "reset", "setQuality", "setPlaying"]) expect(() => inst[m]()).not.toThrow();
    inst.update({ values: { palette: "viridis" } }, ["palette"]);
    inst.destroy();
    expect(ctx.clearMessage).toHaveBeenCalledTimes(1);
    expect(UNSUPPORTED_TEXT).toBe("The dunes need WebGL 2, which this browser or device doesn't offer. The other visualizations still work.");
  });

  test("the unsupported picture is the palette's sky, top colour to horizon colour", () => {
    const ops = [];
    const g = {
      createLinearGradient: (...args) => {
        ops.push(["gradient", ...args]);
        return { addColorStop: (...s) => ops.push(["stop", ...s]) };
      },
      fillRect: (...args) => ops.push(["fill", ...args]),
      set fillStyle(v) {
        ops.push(["style"]);
      },
    };
    const canvas = { width: 200, height: 100, getContext: () => g };
    const ctx = { palette: paletteLut, showMessage: vi.fn(), clearMessage: vi.fn() };
    createDunesUnsupported(canvas, { values: { palette: "dusk" } }, ctx);
    const lut = paletteLut("dusk");
    const css = (t) => {
      const i = Math.round(t * 255) * 3;
      return `rgb(${lut[i]}, ${lut[i + 1]}, ${lut[i + 2]})`;
    };
    expect(ops).toContainEqual(["gradient", 0, 0, 0, 100 * C.HORIZON_FRAC]);
    expect(ops).toContainEqual(["stop", 0, css(C.PAL_SKY_TOP)]);
    expect(ops).toContainEqual(["stop", 1, css(C.PAL_SKY_HORIZON)]);
    expect(ops).toContainEqual(["fill", 0, 0, 200, 100]);
  });
});
