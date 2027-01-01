// The audio-reactive fluid instance with a fake fluid and the real controller over a fake session
// (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §4; revised 2026-12-12, task T100, and 2026-12-13,
// task T165: the server analyses again, so there is nothing to pump). The session, actions, messages and panels are
// the controller's (audioController.test.js); this file keeps what is the fluid's.
import { afterEach, describe, expect, test, vi } from "vitest";
import { createAudioFluidInstance, colorAtFor, DEMO_STRENGTH, FLUID_VALUES } from "../../../studio/visualizations/audioFluid/instance.js";
import { createAudioController, SOURCE_TITLE, CONNECTION_TITLE } from "../../../studio/audio/audioController.js";
import { paletteLut } from "../../../studio/core/palettes.js";
import { createRng } from "../../../studio/core/rng.js";

const VALUES = { palette: "magma", demo: false };
const sound = (o = {}) => ({ timestamp: 0, spectrum: [], bass: 0.8, mid: 0.8, treble: 0.5, power: 0.8, centroid: 1000, onset: false, sound: 0.8, soundActive: true, soundOnset: false, ...o });

function setup({ values = {} } = {}) {
  const log = [];
  const fluid = {
    inject: vi.fn((s) => log.push(["inject", s.length])),
    step: vi.fn(() => log.push(["step"])),
    render: vi.fn(),
    update: vi.fn(),
    reset: vi.fn(),
    resize: vi.fn(),
    setQuality: vi.fn(),
    pointer: vi.fn(() => "fluid"),
    destroy: vi.fn(),
  };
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
    palette: () => Uint8Array.from({ length: 768 }, (_, i) => i % 256),
    reportStats: vi.fn(),
    reportDetails: vi.fn(),
    reportNotice: vi.fn(),
    showMessage: vi.fn(),
    clearMessage: vi.fn(),
    requestPlay: vi.fn(),
  };
  const deps = { AudioContext: class {}, AudioWorkletNode: class {}, WebSocket: class {} };
  const controller = createAudioController({ ctx, deps, createSession });
  const inst = createAudioFluidInstance({ config: { values: { ...VALUES, ...values }, seed: 1 }, ctx, fluid, controller });
  return { inst, fluid, ctx, sessions, createSession, log, controller };
}

afterEach(() => vi.restoreAllMocks());

/** One animation frame: due frames are taken in step(), render() ends the frame. */
const frame = (inst) => {
  inst.step();
  inst.render();
};

describe("no source: still and empty", () => {
  test("nothing is added, so the fluid settles", () => {
    const { inst, fluid, createSession } = setup();
    for (let i = 0; i < 120; i++) inst.step();
    expect(fluid.inject).not.toHaveBeenCalled();
    expect(fluid.step).toHaveBeenCalledTimes(120);
    expect(createSession).not.toHaveBeenCalled();
  });

  test("only the catalog picture's hidden demo setting runs the demonstration pulse, at reduced strength, every step", () => {
    const { inst, fluid, log, createSession } = setup({ values: { demo: true } });
    for (let i = 0; i < 60; i++) inst.step();
    expect(fluid.inject).toHaveBeenCalled();
    expect(log.findIndex((e) => e[0] === "inject")).toBeLessThan(log.findIndex((e) => e[0] === "step"));
    const gains = fluid.inject.mock.calls.flatMap(([s]) => s.map((x) => x.gain));
    expect(Math.max(...gains)).toBeLessThanOrEqual(2 * 4 * DEMO_STRENGTH + 1e-9);
    expect(createSession).not.toHaveBeenCalled();
  });
});

describe("the microphone", () => {
  test("sound frames are taken once per animation frame, and their splats go in before the fluid steps", () => {
    const { inst, sessions, fluid, log } = setup();
    inst.action("mic");
    const s = sessions[0];
    s.queue.push(sound({ soundOnset: true }));
    inst.step();
    inst.step(); // a second step in the same animation frame (speed 2×)
    expect(s.takeDue).toHaveBeenCalledTimes(1);
    inst.render();
    inst.step();
    expect(s.takeDue).toHaveBeenCalledTimes(2);
    expect(fluid.inject.mock.calls[0][0].some((x) => x.radiusScale === 1.8)).toBe(true);
    expect(log[0][0]).toBe("inject");
  });

  test("frames that are due wait for the next step: a frame with no step (speed below 1×) takes none", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    sessions[0].queue.push(sound({ soundOnset: true }));
    inst.render();
    inst.render();
    expect(sessions[0].takeDue).not.toHaveBeenCalled();
    inst.step();
    expect(sessions[0].takeDue).toHaveBeenCalledTimes(1);
    expect(fluid.inject).toHaveBeenCalled();
  });

  test("the room's noise, however loud, adds nothing", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(sound({ soundActive: false, soundOnset: false, onset: i % 10 === 0, power: 0.95 }));
      frame(inst);
    }
    expect(fluid.inject).not.toHaveBeenCalled();
  });

  test("when the sound stops, nothing more is added within 2 s", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(sound({ soundOnset: i % 20 === 0 }));
      frame(inst);
    }
    expect(fluid.inject).toHaveBeenCalled();
    for (let i = 0; i < 120; i++) {
      sessions[0].queue.push(sound({ soundActive: false, power: 0.3, sound: 0.3 }));
      frame(inst);
    }
    fluid.inject.mockClear();
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(sound({ soundActive: false, power: 0.3, sound: 0.3 }));
      frame(inst);
    }
    expect(fluid.inject).not.toHaveBeenCalled();
  });

  test("Stop stops the session, and the fluid gets nothing more", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    sessions[0].queue.push(sound({ soundOnset: true }));
    frame(inst);
    inst.action("stop");
    expect(sessions[0].stop).toHaveBeenCalled();
    fluid.inject.mockClear();
    for (let i = 0; i < 120; i++) frame(inst);
    expect(fluid.inject).not.toHaveBeenCalled();
  });

  test("the studio's Pause and Play reach the session", () => {
    const { inst, sessions } = setup();
    inst.action("mic");
    inst.setPlaying(false);
    inst.setPlaying(true);
    expect(sessions[0].pause).toHaveBeenCalledTimes(1);
    expect(sessions[0].play).toHaveBeenCalledTimes(1);
  });

  test("keys m, s and d run their actions; f and other keys are not taken; pointer events stir the fluid", () => {
    const { inst, sessions } = setup();
    expect(inst.pointer({ type: "key", key: "m" })).toBe(true);
    expect(sessions.at(-1).kind).toBe("mic");
    expect(inst.pointer({ type: "key", key: "s" })).toBe(true);
    expect(sessions.at(-1).stop).toHaveBeenCalled();
    expect(inst.pointer({ type: "key", key: "d" })).toBe(true);
    expect(inst.pointer({ type: "key", key: "f" })).toBe(false);
    expect(inst.pointer({ type: "key", key: "x" })).toBe(false);
    expect(inst.pointer({ type: "move", x: 1, y: 2 })).toBe("fluid");
  });

  test("leaving stops the session and destroys the fluid", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    inst.destroy();
    expect(sessions[0].stop).toHaveBeenCalled();
    expect(fluid.destroy).toHaveBeenCalled();
  });

  test("the panels are the Microphone and WebSocket panels, with the fluid's levels, about twice a second", () => {
    const { inst, ctx } = setup();
    inst.action("mic");
    ctx.reportDetails.mockClear();
    for (let i = 0; i < 60; i++) frame(inst);
    const titles = ctx.reportDetails.mock.calls.map(([d]) => d.title);
    expect(titles.filter((t) => t === SOURCE_TITLE)).toHaveLength(2);
    expect(titles.filter((t) => t === CONNECTION_TITLE)).toHaveLength(2);
    expect(titles).not.toContain("Analysis");
    const mic = ctx.reportDetails.mock.calls.filter(([d]) => d.title === SOURCE_TITLE).at(-1)[0].stats;
    expect(mic).toMatchObject({ source: "Microphone", latencyMs: 40, bass: expect.stringMatching(/^\d\.\d\d$/), framesPerSecond: 86 });
    const ws = ctx.reportDetails.mock.calls.filter(([d]) => d.title === CONNECTION_TITLE).at(-1)[0].stats;
    expect(ws).toMatchObject({ connection: "open", requestsSent: 12, responsesReceived: 10, waiting: 2 });
    expect(ctx.reportStats).not.toHaveBeenCalled();
  });
});

describe("the palette is the only setting", () => {
  test("a palette change reaches the fluid with the fixed fluid values, without touching the session", () => {
    const { inst, sessions, fluid, createSession } = setup();
    inst.action("mic");
    inst.update({ values: { ...VALUES, palette: "viridis" }, seed: 1 }, ["palette"]);
    const [cfg, changed] = fluid.update.mock.calls.at(-1);
    expect(changed).toEqual(["palette"]);
    expect(cfg.values).toMatchObject({ ...FLUID_VALUES, palette: "viridis" });
    expect(sessions[0].stop).not.toHaveBeenCalled();
    expect(createSession).toHaveBeenCalledTimes(1);
  });
});

describe("palette colours", () => {
  test("a vivid palette is used across its whole range: the mapping's 25%..95% becomes its first..last colour", () => {
    const at = colorAtFor("electric-neon", paletteLut("electric-neon"));
    expect(at(0.25).map((c) => Math.round(c * 255))).toEqual([0xff, 0x00, 0x6e]);
    expect(at(0.95).map((c) => Math.round(c * 255))).toEqual([0x3a, 0x86, 0xff]);
  });

  test("the usual palettes keep skipping their dark start", () => {
    const lut = paletteLut("magma");
    const at = colorAtFor("magma", lut);
    expect(at(0.25).map((c) => Math.round(c * 255))).toEqual([0, 1, 2].map((c) => lut[Math.round(0.25 * 255) * 3 + c]));
  });
});
