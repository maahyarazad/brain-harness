// The audio-reactive fluid instance with a fake fluid and a fake session
// (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §4; tasks T044, T056, T060, T066, T072).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("../../../studio/core/exportFile.js", async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: vi.fn() }));

import { createAudioFluidInstance, NO_SOURCE, SKIPPED_NOTE, NO_DATA_NOTE, DEMO_STRENGTH } from "../../../studio/visualizations/audioFluid/instance.js";
import { downloadBlob } from "../../../studio/core/exportFile.js";
import { createRng } from "../../../studio/core/rng.js";
import { messageFor } from "../../../studio/audio/messages.js";
import { createFeatureStore } from "../../../studio/audio/featureStore.js";

const VALUES = { bassPush: 1, midSwirl: 1, trebleSparkle: 1, sensitivity: "medium", smoothing: 0, colorFrom: "brightness", curl: 25, velocityDissipation: 0.6, densityDissipation: 1.2, splatRadius: 0.25, palette: "magma", quality: "auto" };
const frame = (o = {}) => ({ timestamp: 0, spectrum: [], bass: 0.8, mid: 0.8, treble: 0.5, power: 0.7, centroid: 1000, onset: false, ...o });

function setup({ supported = true, now } = {}) {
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
      label: opts.kind === "mic" ? "Microphone" : opts.file?.name,
      state: "playing",
      queue: [],
      delay: 0.25,
      latencyMs: 80,
      framesPerSecond: 86,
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
    reportNotice: vi.fn(),
    showMessage: vi.fn(),
    clearMessage: vi.fn(),
    requestPlay: vi.fn(),
  };
  class FakeAudioContext {
    constructor() {
      this.state = "running";
      FakeAudioContext.made.push(this);
    }
    resume() {
      return Promise.resolve();
    }
    close() {
      this.state = "closed";
      return Promise.resolve();
    }
  }
  FakeAudioContext.made = [];
  const deps = supported ? { AudioContext: FakeAudioContext, AudioWorkletNode: function () {} } : { AudioContext: FakeAudioContext };
  const inst = createAudioFluidInstance({ config: { values: { ...VALUES }, seed: 3 }, ctx, fluid, createSession, deps, now });
  return { inst, fluid, ctx, sessions, createSession, log, deps };
}

let clickSpy;
beforeEach(() => {
  clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function chooseFile(name = "track.mp3") {
  const input = document.querySelector('input[type="file"]');
  Object.defineProperty(input, "files", { value: [{ name }], configurable: true });
  input.dispatchEvent(new Event("change"));
}

describe("no source: the demonstration pulse (US2)", () => {
  test("each step injects demo splats at reduced strength, then steps the fluid; the readout says there is no source", () => {
    const { inst, fluid, log, ctx, createSession } = setup();
    expect(ctx.reportStats).toHaveBeenCalledWith({ source: NO_SOURCE });
    for (let i = 0; i < 60; i++) inst.step();
    expect(fluid.inject).toHaveBeenCalled();
    expect(log.findIndex((e) => e[0] === "inject")).toBeLessThan(log.findIndex((e) => e[0] === "step"));
    const gains = fluid.inject.mock.calls.flatMap(([s]) => s.map((x) => x.gain));
    expect(Math.max(...gains)).toBeLessThanOrEqual(2 * 4 * DEMO_STRENGTH + 1e-9);
    expect(createSession).not.toHaveBeenCalled();
  });
});

describe("a file source (US2)", () => {
  test("Audio file… opens a hidden audio file picker inside the click, with an AudioContext made in that click", () => {
    const { inst, deps } = setup();
    inst.action("file");
    const input = document.querySelector('input[type="file"]');
    expect(input.accept).toBe("audio/*");
    expect(input.style.display).toBe("none");
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(deps.AudioContext.made).toHaveLength(1);
  });

  test("choosing a file starts a file session with that file and context, and asks the studio to play", () => {
    const { inst, sessions, ctx, deps } = setup();
    inst.action("file");
    chooseFile("song.ogg");
    expect(sessions).toHaveLength(1);
    expect(sessions[0].opts).toMatchObject({ kind: "file", file: { name: "song.ogg" }, audioContext: deps.AudioContext.made[0] });
    expect(sessions[0].start).toHaveBeenCalled();
    expect(ctx.requestPlay).toHaveBeenCalled();
  });

  test("while playing, due frames are taken once per animation frame and their splats go in before the fluid steps", () => {
    const { inst, sessions, fluid, log } = setup();
    inst.action("file");
    chooseFile();
    const s = sessions[0];
    s.queue.push(frame({ onset: true }));
    inst.step();
    inst.step(); // a second step in the same animation frame (speed 2×)
    expect(s.takeDue).toHaveBeenCalledTimes(1);
    inst.render();
    inst.step();
    expect(s.takeDue).toHaveBeenCalledTimes(2);
    expect(fluid.inject.mock.calls[0][0].some((x) => x.radiusScale === 1.8)).toBe(true);
    expect(log[0][0]).toBe("inject");
  });

  test("Stop stops the session and the demonstration pulse comes back", () => {
    const { inst, sessions, createSession } = setup();
    inst.action("file");
    chooseFile();
    inst.action("stop");
    expect(sessions[0].stop).toHaveBeenCalled();
    inst.step();
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(sessions[0].takeDue).not.toHaveBeenCalled();
  });

  test("the studio's Pause and Play reach the session", () => {
    const { inst, sessions } = setup();
    inst.action("file");
    chooseFile();
    inst.setPlaying(false);
    inst.setPlaying(true);
    expect(sessions[0].pause).toHaveBeenCalledTimes(1);
    expect(sessions[0].play).toHaveBeenCalledTimes(1);
  });

  test("keys f, s, m and d run their actions; other keys are not taken; pointer events stir the fluid", () => {
    const { inst, sessions } = setup();
    expect(inst.pointer({ type: "key", key: "f" })).toBe(true);
    expect(clickSpy).toHaveBeenCalled();
    expect(inst.pointer({ type: "key", key: "m" })).toBe(true);
    expect(sessions.at(-1).kind).toBe("mic");
    expect(inst.pointer({ type: "key", key: "s" })).toBe(true);
    expect(sessions.at(-1).stop).toHaveBeenCalled();
    expect(inst.pointer({ type: "key", key: "x" })).toBe(false);
    expect(inst.pointer({ type: "move", x: 1, y: 2 })).toBe("fluid");
  });

  test("leaving stops the session, removes the picker and destroys the fluid", () => {
    const { inst, sessions, fluid } = setup();
    inst.action("file");
    chooseFile();
    inst.destroy();
    expect(sessions[0].stop).toHaveBeenCalled();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(fluid.destroy).toHaveBeenCalled();
  });

  test("the readout is updated about 4 times a second with source, sync delay and levels", () => {
    const { inst, ctx } = setup();
    inst.action("file");
    chooseFile("track.mp3");
    ctx.reportStats.mockClear();
    for (let i = 0; i < 60; i++) {
      inst.step();
      inst.render();
    }
    expect(ctx.reportStats).toHaveBeenCalledTimes(4);
    const stats = ctx.reportStats.mock.calls.at(-1)[0];
    expect(Object.keys(stats)).toEqual(["source", "syncDelayMs", "bass", "mid", "treble", "framesPerSecond"]);
    expect(stats).toMatchObject({ source: "track.mp3", syncDelayMs: 250, framesPerSecond: 86 });
  });
});

describe("the microphone (US3)", () => {
  test("Microphone stops a playing file, starts a mic session and asks the studio to play; the readout shows latency", () => {
    const { inst, sessions, ctx } = setup();
    inst.action("file");
    chooseFile();
    inst.action("mic");
    expect(sessions[0].stop).toHaveBeenCalled();
    expect(sessions[1].opts.kind).toBe("mic");
    expect(ctx.requestPlay).toHaveBeenCalledTimes(2);
    ctx.reportStats.mockClear();
    for (let i = 0; i < 15; i++) inst.render();
    const stats = ctx.reportStats.mock.calls.at(-1)[0];
    expect(stats.latencyMs).toBe(80);
    expect(stats.syncDelayMs).toBeUndefined();
  });
});

describe("settings apply live (US4)", () => {
  test("a knob change reaches the mapping and the fluid without touching the session", () => {
    const { inst, sessions, fluid, createSession } = setup();
    inst.action("file");
    chooseFile();
    const cfg = { values: { ...VALUES, bassPush: 0 }, seed: 3 };
    inst.update(cfg, ["bassPush"]);
    sessions[0].queue.push(frame({ onset: true }));
    inst.step();
    expect(fluid.inject.mock.calls.flat(2).some((x) => x.radiusScale === 1.8)).toBe(false);
    inst.update({ ...cfg, values: { ...cfg.values, quality: "low" } }, ["quality"]);
    expect(fluid.update).toHaveBeenLastCalledWith(expect.anything(), ["quality"], undefined);
    expect(sessions[0].stop).not.toHaveBeenCalled();
    expect(fluid.reset).not.toHaveBeenCalled();
    expect(createSession).toHaveBeenCalledTimes(1);
  });
});

describe("failures (US5)", () => {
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
    inst.action("file");
    chooseFile();
    sessions[0].opts.onState("failed", { error: { code: "undecodable" } });
    expect(ctx.showMessage.mock.calls.at(-1)[0]).toEqual({ text: messageFor("undecodable").text });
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

  test("a browser that cannot capture audio: a message at once, the demo still runs, and the sources say so again", () => {
    const { inst, ctx, fluid, createSession } = setup({ supported: false });
    expect(ctx.showMessage).toHaveBeenCalledWith({ text: messageFor("unsupported").text });
    inst.step();
    expect(fluid.inject).toHaveBeenCalled();
    inst.action("mic");
    inst.action("file");
    expect(ctx.showMessage).toHaveBeenCalledTimes(3);
    expect(createSession).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  test("music the browser will not start without a click shows a Play button that starts it", () => {
    const { inst, sessions, ctx } = setup();
    inst.action("file");
    chooseFile();
    sessions[0].opts.onState("paused", { needsGesture: true });
    const msg = ctx.showMessage.mock.calls.at(-1)[0];
    expect(msg.actionLabel).toBe("Play");
    msg.onAction();
    expect(ctx.requestPlay).toHaveBeenCalled();
    expect(sessions[0].play).toHaveBeenCalled();
  });
});

describe("Download data (US6)", () => {
  test("with nothing analysed yet, a note and no download", () => {
    const { inst, ctx } = setup();
    inst.action("download");
    expect(ctx.reportNotice).toHaveBeenCalledWith(NO_DATA_NOTE);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  test("with data, a JSON file named after the source (also after Stop, and by key d)", () => {
    downloadBlob.mockClear();
    const { inst, sessions } = setup();
    inst.action("file");
    chooseFile("My Song.mp3");
    const store = createFeatureStore({ sampleRate: 44100, fftSize: 1024, hopSize: 512, source: { kind: "file", label: "My Song.mp3" } });
    store.append({ ...frame(), spectrum: new Array(32).fill(0.5) });
    sessions[0].store = store;
    inst.action("stop");
    expect(inst.pointer({ type: "key", key: "d" })).toBe(true);
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(blob.type).toBe("application/json");
    expect(name).toMatch(/^sync-audio-visual-my-song-mp3-\d{8}-\d{6}\.json$/);
  });
});
