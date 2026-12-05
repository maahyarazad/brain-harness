// The audio-reactive fluid instance with a fake fluid and a fake session
// (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §4). Microphone only, voice only, palette only.
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("../../../studio/core/exportFile.js", async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: vi.fn() }));

import { createAudioFluidInstance, colorAtFor, NO_SOURCE, SKIPPED_NOTE, NO_DATA_NOTE, DEMO_STRENGTH, FLUID_VALUES, DETAILS_TITLE, SOURCE_TITLE } from "../../../studio/visualizations/audioFluid/instance.js";
import { paletteLut } from "../../../studio/core/palettes.js";
import { downloadBlob } from "../../../studio/core/exportFile.js";
import { createRng } from "../../../studio/core/rng.js";
import { messageFor } from "../../../studio/audio/messages.js";
import { createFeatureStore } from "../../../studio/audio/featureStore.js";

const VALUES = { palette: "magma", demo: false };
const voice = (o = {}) => ({ timestamp: 0, spectrum: [], bass: 0.8, mid: 0.8, treble: 0.5, power: 0.8, centroid: 1000, onset: false, voice: 0.8, voiceActive: true, voiceOnset: false, ...o });

function setup({ supported = true, now, values = {}, requests = { sent: 120, received: 114, waiting: 6, dropped: 0 } } = {}) {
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
      latencyMs: 80,
      framesPerSecond: 86,
      requests,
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
  const deps = supported ? { AudioContext: class {}, AudioWorkletNode: class {} } : { AudioContext: class {} };
  const inst = createAudioFluidInstance({ config: { values: { ...VALUES, ...values }, seed: 1 }, ctx, fluid, createSession, deps, now });
  return { inst, fluid, ctx, sessions, createSession, log };
}

afterEach(() => vi.restoreAllMocks());

/** The last values reported for the Microphone panel below the playback controls. */
const controlsPanel = (ctx) => ctx.reportDetails.mock.calls.filter(([d]) => d?.slot === "controls").at(-1)[0].stats;

/** One animation frame: due frames are taken in step(), render() ends the frame. */
const frame = (inst) => {
  inst.step();
  inst.render();
};

describe("no source: still and empty", () => {
  test("nothing is added, so the fluid settles; the readout says to press Microphone", () => {
    const { inst, fluid, ctx, createSession } = setup();
    expect(ctx.reportDetails).toHaveBeenCalledWith({
      slot: "controls",
      title: SOURCE_TITLE,
      stats: { source: NO_SOURCE, latencyMs: null, bass: null, mid: null, treble: null, framesPerSecond: null },
    });
    for (let i = 0; i < 120; i++) inst.step();
    expect(fluid.inject).not.toHaveBeenCalled();
    expect(fluid.step).toHaveBeenCalledTimes(120);
    expect(createSession).not.toHaveBeenCalled();
  });

  test("only the catalog picture's hidden demo setting runs the demonstration pulse, at reduced strength", () => {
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
  test("Microphone starts a microphone session and asks the studio to play; there is no other source", () => {
    const { inst, sessions, ctx } = setup();
    inst.action("mic");
    expect(sessions).toHaveLength(1);
    expect(sessions[0].opts.kind).toBe("mic");
    expect(sessions[0].start).toHaveBeenCalled();
    expect(ctx.requestPlay).toHaveBeenCalled();
    inst.action("file");
    expect(sessions).toHaveLength(1);
  });

  test("voice frames are taken once per animation frame and their splats go in before the fluid steps", () => {
    const { inst, sessions, fluid, log } = setup();
    inst.action("mic");
    const s = sessions[0];
    s.queue.push(voice({ voiceOnset: true }));
    inst.step();
    inst.step(); // a second step in the same animation frame (speed 2×)
    expect(s.takeDue).toHaveBeenCalledTimes(1);
    inst.render();
    inst.step();
    expect(s.takeDue).toHaveBeenCalledTimes(2);
    expect(fluid.inject.mock.calls[0][0].some((x) => x.radiusScale === 1.8)).toBe(true);
    expect(log[0][0]).toBe("inject");
  });

  test("loud sound that is not voice adds nothing", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(voice({ voiceActive: false, voiceOnset: false, onset: i % 10 === 0, power: 0.95 }));
      frame(inst);
    }
    expect(fluid.inject).not.toHaveBeenCalled();
  });

  test("when the voice stops, nothing more is added within 2 s", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(voice({ voiceOnset: i % 20 === 0 }));
      frame(inst);
    }
    expect(fluid.inject).toHaveBeenCalled();
    for (let i = 0; i < 120; i++) {
      sessions[0].queue.push(voice({ voiceActive: false, power: 0.3, voice: 0.3 }));
      frame(inst);
    }
    fluid.inject.mockClear();
    for (let i = 0; i < 60; i++) {
      sessions[0].queue.push(voice({ voiceActive: false, power: 0.3, voice: 0.3 }));
      frame(inst);
    }
    expect(fluid.inject).not.toHaveBeenCalled();
  });

  test("Stop stops the session, and the fluid gets nothing more", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("mic");
    sessions[0].queue.push(voice({ voiceOnset: true }));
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

  test("the levels are in the Microphone panel, updated about twice a second; the status line gets none", () => {
    const { inst, ctx, sessions } = setup();
    inst.action("mic");
    ctx.reportDetails.mockClear();
    for (let i = 0; i < 60; i++) frame(inst);
    expect(ctx.reportDetails.mock.calls.filter(([d]) => d?.slot === "controls")).toHaveLength(2);
    const stats = controlsPanel(ctx);
    expect(Object.keys(stats)).toEqual(["source", "latencyMs", "bass", "mid", "treble", "framesPerSecond"]);
    expect(stats).toMatchObject({ bass: expect.stringMatching(/^\d\.\d\d$/), framesPerSecond: 86 });
    expect(ctx.reportStats).not.toHaveBeenCalled();

    // Paused: no audio is streaming, so the levels are dashes again.
    sessions[0].state = "paused";
    for (let i = 0; i < 30; i++) frame(inst);
    expect(controlsPanel(ctx)).toMatchObject({ source: "Microphone (paused)", bass: null, mid: null, treble: null, framesPerSecond: null });
  });

  test("the WebSocket panel: every field shown (dashes, i.e. null, before a session), then the counts, kept after Stop", () => {
    const { inst, ctx, sessions } = setup();
    expect(ctx.reportDetails).toHaveBeenLastCalledWith({
      title: DETAILS_TITLE,
      stats: { connection: "not connected", requestsSent: null, responsesReceived: null, waiting: null, waitingMs: null, dropped: null },
    });
    inst.action("mic");
    for (let i = 0; i < 30; i++) frame(inst);
    expect(controlsPanel(ctx)).toMatchObject({ source: "Microphone", latencyMs: 80, framesPerSecond: 86 });
    expect(ctx.reportDetails.mock.calls.at(-1)[0].stats).toEqual({
      connection: "open",
      requestsSent: 120,
      responsesReceived: 114,
      waiting: 6,
      waitingMs: 70, // 6 chunks × 11.6 ms
      dropped: 0,
    });
    sessions[0].requests = { sent: 300, received: 298, waiting: 2, dropped: 1 };
    inst.action("stop");
    expect(ctx.reportDetails.mock.calls.at(-1)[0].stats).toMatchObject({ connection: "closed", requestsSent: 300, responsesReceived: 298, waiting: 2, dropped: 1 });
    // The last latency stays after Stop; the levels go back to dashes.
    expect(controlsPanel(ctx)).toEqual({ source: NO_SOURCE, latencyMs: 80, bass: null, mid: null, treble: null, framesPerSecond: null });
  });

  test("latency is a dash until the first response arrives", () => {
    const { inst, ctx } = setup({ requests: { sent: 4, received: 0, waiting: 4, dropped: 0 } });
    inst.action("mic");
    for (let i = 0; i < 30; i++) frame(inst);
    expect(ctx.reportDetails.mock.calls.at(-1)[0].stats).toMatchObject({ connection: "open", requestsSent: 4, responsesReceived: 0 });
    expect(controlsPanel(ctx)).toMatchObject({ source: "Microphone", latencyMs: null });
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

describe("failures", () => {
  test("a retryable failure shows its message with Try again, which retries", () => {
    const { inst, sessions, ctx } = setup();
    inst.action("mic");
    sessions[0].opts.onState("failed", { error: { code: "busy" } });
    const msg = ctx.showMessage.mock.calls.at(-1)[0];
    expect(msg).toMatchObject({ text: messageFor("busy").text, actionLabel: "Try again" });
    msg.onAction();
    expect(sessions[0].retry).toHaveBeenCalled();
    sessions[0].opts.onState("playing", {});
    expect(ctx.clearMessage).toHaveBeenCalled();
  });

  test("a failure that retrying cannot fix has no button", () => {
    const { inst, sessions, ctx } = setup();
    inst.action("mic");
    sessions[0].opts.onState("failed", { error: { code: "mic-insecure" } });
    expect(ctx.showMessage.mock.calls.at(-1)[0]).toEqual({ text: messageFor("mic-insecure").text });
  });

  test("dropped audio shows a short note at most once every 10 s", () => {
    let t = 0;
    const { inst, sessions, ctx } = setup({ now: () => t });
    inst.action("mic");
    sessions[0].opts.onDrop({ where: "input", bytes: 2048 });
    sessions[0].opts.onDrop({ where: "input", bytes: 2048 });
    t = 9000;
    sessions[0].opts.onDrop({ where: "input", bytes: 2048 });
    t = 10001;
    sessions[0].opts.onDrop({ where: "input", bytes: 2048 });
    expect(ctx.reportNotice.mock.calls.filter(([m]) => m === SKIPPED_NOTE)).toHaveLength(2);
  });

  test("a browser that cannot capture audio: a message at once, the fluid stays still, and Microphone says so again", () => {
    const { inst, ctx, fluid, createSession } = setup({ supported: false });
    expect(ctx.showMessage).toHaveBeenCalledWith({ text: messageFor("unsupported").text });
    inst.step();
    expect(fluid.inject).not.toHaveBeenCalled();
    inst.action("mic");
    expect(ctx.showMessage).toHaveBeenCalledTimes(2);
    expect(createSession).not.toHaveBeenCalled();
  });
});

describe("Download data", () => {
  test("with nothing analysed yet, a note and no download", () => {
    const { inst, ctx } = setup();
    inst.action("download");
    expect(ctx.reportNotice).toHaveBeenCalledWith(NO_DATA_NOTE);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  test("with data, a JSON file named after the source (also after Stop, and by key d)", () => {
    downloadBlob.mockClear();
    const { inst, sessions } = setup();
    inst.action("mic");
    const store = createFeatureStore({ sampleRate: 44100, fftSize: 1024, hopSize: 512, source: { kind: "mic", label: "Microphone" } });
    store.append({ ...voice(), spectrum: new Array(32).fill(0.5) });
    sessions[0].store = store;
    inst.action("stop");
    expect(inst.pointer({ type: "key", key: "d" })).toBe(true);
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(blob.type).toBe("application/json");
    expect(name).toMatch(/^sync-audio-visual-microphone-\d{8}-\d{6}\.json$/);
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

