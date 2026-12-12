// specs/006-sync-audio-visual/contracts/audio-client.md § audioController.js (task T099): the actions, session
// lifecycle, messages, notices, Download data and the two panels both Sync Audio Visual visualizations share.
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("../../../studio/core/exportFile.js", async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: vi.fn() }));

import {
  createAudioController,
  NO_SOURCE,
  SOURCE_TITLE,
  ANALYSIS_TITLE,
  NOT_STARTED,
  SKIPPED_NOTE,
  NO_DATA_NOTE,
  GESTURE_TEXT,
} from "../../../studio/audio/audioController.js";
import { downloadBlob } from "../../../studio/core/exportFile.js";
import { messageFor } from "../../../studio/audio/messages.js";
import { createFeatureStore } from "../../../studio/audio/featureStore.js";
import { demoFrame } from "../../../studio/audio/demo.js";

const ANALYSIS = { engine: "gpu", reason: null, analysed: 120, onGpu: 118, onCpu: 2, inFlight: 1, dropped: 0, takeovers: 1 };
const frame = (o = {}) => ({ timestamp: 0, spectrum: new Array(32).fill(0.5), bass: 0.8, mid: 0.8, treble: 0.5, power: 0.8, centroid: 1000, onset: false, voice: 0.8, voiceActive: true, voiceOnset: false, ...o });

function setup({ supported = true, address = "", analysis = ANALYSIS, now } = {}) {
  const sessions = [];
  const createSession = vi.fn((opts) => {
    const s = {
      opts,
      kind: opts.kind,
      label: "Microphone",
      state: "playing",
      queue: [],
      latencyMs: 42,
      framesPerSecond: 86,
      analysis,
      store: null,
      start: vi.fn(),
      stop: vi.fn(function () {
        this.state = "stopped";
      }),
      pause: vi.fn(),
      play: vi.fn(),
      retry: vi.fn(),
      pump: vi.fn(),
      takeDue: vi.fn(function () {
        return this.queue.splice(0);
      }),
    };
    sessions.push(s);
    return s;
  });
  const ctx = {
    reportDetails: vi.fn(),
    reportNotice: vi.fn(),
    showMessage: vi.fn(),
    clearMessage: vi.fn(),
    requestPlay: vi.fn(),
  };
  const deps = supported ? { AudioContext: class {}, AudioWorkletNode: class {} } : { AudioContext: class {} };
  const onSourceChange = vi.fn();
  const gpu = { name: "the visualization's GL context" };
  const c = createAudioController({ ctx, deps, createSession, analysisGpu: gpu, readAddress: () => address, now, onSourceChange });
  return { c, ctx, sessions, createSession, gpu, onSourceChange };
}

const panel = (ctx, title) => ctx.reportDetails.mock.calls.filter(([d]) => d?.title === title).at(-1)?.[0];

afterEach(() => vi.clearAllMocks());

describe("actions", () => {
  test("Microphone starts a microphone session on the visualization's GL context and asks the studio to play", () => {
    const { c, sessions, ctx, gpu, onSourceChange } = setup();
    c.action("mic");
    expect(sessions).toHaveLength(1);
    expect(sessions[0].opts).toMatchObject({ kind: "mic", analysisGpu: gpu, force: "auto" });
    expect(sessions[0].start).toHaveBeenCalled();
    expect(ctx.requestPlay).toHaveBeenCalled();
    expect(onSourceChange).toHaveBeenCalled();
    expect(c.active).toBe(true);
    c.action("file"); // there is no other source
    expect(sessions).toHaveLength(1);
  });

  test("?fft=cpu in the address forces the CPU engine", () => {
    const { c, sessions } = setup({ address: "?seed=4&fft=cpu" });
    c.action("mic");
    expect(sessions[0].opts.force).toBe("cpu");
  });

  test("Microphone again replaces the session; Stop stops it", () => {
    const { c, sessions } = setup();
    c.action("mic");
    c.action("mic");
    expect(sessions[0].stop).toHaveBeenCalled();
    c.action("stop");
    expect(sessions[1].stop).toHaveBeenCalled();
    expect(c.active).toBe(false);
  });

  test("the studio's Pause and Play reach the session, only while it is active", () => {
    const { c, sessions } = setup();
    c.setPlaying(true); // no session: nothing to do
    c.action("mic");
    c.setPlaying(false);
    c.setPlaying(true);
    expect(sessions[0].pause).toHaveBeenCalledTimes(1);
    expect(sessions[0].play).toHaveBeenCalledTimes(1);
  });

  test("destroy() stops the session, and nothing is reported afterwards", () => {
    const { c, sessions, ctx } = setup();
    c.action("mic");
    c.destroy();
    expect(sessions[0].stop).toHaveBeenCalled();
    ctx.reportDetails.mockClear();
    c.report({ levels: { bass: 1, mid: 1, treble: 1 } });
    expect(ctx.reportDetails).not.toHaveBeenCalled();
  });
});

describe("frames, once per animation frame", () => {
  test("a playing session's due frames are taken once until endFrame(); pump() too", () => {
    const { c, sessions } = setup();
    c.action("mic");
    const s = sessions[0];
    s.queue.push(frame());
    c.pump();
    expect(c.takeFrames({}, 1)).toEqual({ frames: [frame()], demo: false });
    c.pump();
    expect(c.takeFrames({}, 1)).toEqual({ frames: [], demo: false }); // a second step in the same frame
    expect(s.pump).toHaveBeenCalledTimes(1);
    expect(s.takeDue).toHaveBeenCalledTimes(1);
    c.endFrame();
    c.pump();
    c.takeFrames({}, 1);
    expect(s.pump).toHaveBeenCalledTimes(2);
    expect(s.takeDue).toHaveBeenCalledTimes(2);
  });

  test("a paused session gives no frames", () => {
    const { c, sessions } = setup();
    c.action("mic");
    sessions[0].state = "paused";
    sessions[0].queue.push(frame());
    expect(c.takeFrames({}, 1).frames).toEqual([]);
  });

  test("with no source, the hidden demo setting gives one demonstration frame per call; otherwise nothing", () => {
    const { c } = setup();
    expect(c.takeFrames({ demo: false }, 3)).toEqual({ frames: [], demo: false });
    const a = c.takeFrames({ demo: true }, 3);
    const b = c.takeFrames({ demo: true }, 3);
    expect(a).toEqual({ frames: [demoFrame(0, 3)], demo: true });
    expect(b.frames).toEqual([demoFrame(1, 3)]);
    c.reset();
    expect(c.takeFrames({ demo: true }, 3).frames).toEqual([demoFrame(0, 3)]);
  });
});

describe("messages and notices", () => {
  test("a retryable failure shows its message with Try again, which retries; playing clears it", () => {
    const { c, sessions, ctx } = setup();
    c.action("mic");
    sessions[0].opts.onState("failed", { error: { code: "mic-denied" } });
    const msg = ctx.showMessage.mock.calls.at(-1)[0];
    expect(msg).toMatchObject({ text: messageFor("mic-denied").text, actionLabel: "Try again" });
    msg.onAction();
    expect(sessions[0].retry).toHaveBeenCalled();
    sessions[0].opts.onState("playing", {});
    expect(ctx.clearMessage).toHaveBeenCalled();
  });

  test("a failure that retrying cannot fix has no button", () => {
    const { c, sessions, ctx } = setup();
    c.action("mic");
    sessions[0].opts.onState("failed", { error: { code: "mic-insecure" } });
    expect(ctx.showMessage.mock.calls.at(-1)[0]).toEqual({ text: messageFor("mic-insecure").text });
  });

  test("a browser waiting for a click shows a Play button that plays", () => {
    const { c, sessions, ctx } = setup();
    c.action("mic");
    sessions[0].opts.onState("paused", { needsGesture: true });
    const msg = ctx.showMessage.mock.calls.at(-1)[0];
    expect(msg).toMatchObject({ text: GESTURE_TEXT, actionLabel: "Play" });
    msg.onAction();
    expect(sessions[0].play).toHaveBeenCalled();
  });

  test("dropped audio shows a short note at most once every 10 s", () => {
    let t = 0;
    const { c, sessions, ctx } = setup({ now: () => t });
    c.action("mic");
    sessions[0].opts.onDrop({ frames: 1 });
    sessions[0].opts.onDrop({ frames: 1 });
    t = 9000;
    sessions[0].opts.onDrop({ frames: 1 });
    t = 10001;
    sessions[0].opts.onDrop({ frames: 1 });
    expect(ctx.reportNotice.mock.calls.filter(([m]) => m === SKIPPED_NOTE)).toHaveLength(2);
  });

  test("a browser that cannot capture audio: a message at once, and Microphone shows it again without a session", () => {
    const { c, ctx, createSession } = setup({ supported: false });
    expect(ctx.showMessage).toHaveBeenCalledWith({ text: messageFor("unsupported").text });
    expect(c.supported).toBe(false);
    c.action("mic");
    expect(ctx.showMessage).toHaveBeenCalledTimes(2);
    expect(createSession).not.toHaveBeenCalled();
  });
});

describe("Download data", () => {
  test("with nothing analysed yet, a note and no download", () => {
    const { c, ctx } = setup();
    c.action("download");
    expect(ctx.reportNotice).toHaveBeenCalledWith(NO_DATA_NOTE);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  test("with data, a JSON file named after the source, also after Stop", () => {
    const { c, sessions } = setup();
    c.action("mic");
    const store = createFeatureStore({ sampleRate: 44100, fftSize: 1024, hopSize: 512, source: { kind: "mic", label: "Microphone" } });
    store.append(frame(), "gpu");
    sessions[0].store = store;
    c.action("stop");
    c.action("download");
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(blob.type).toBe("application/json");
    expect(name).toMatch(/^sync-audio-visual-microphone-\d{8}-\d{6}\.json$/);
  });
});

describe("the two panels", () => {
  test("before any session: the Microphone panel says to press Microphone, and the Analysis panel 'not started'", () => {
    const { ctx } = setup();
    expect(panel(ctx, SOURCE_TITLE)).toEqual({ slot: "controls", title: SOURCE_TITLE, stats: { source: NO_SOURCE, latencyMs: null, bass: null, mid: null, treble: null, framesPerSecond: null } });
    expect(panel(ctx, ANALYSIS_TITLE)).toEqual({ title: ANALYSIS_TITLE, stats: { engine: NOT_STARTED, analysed: null, onGpu: null, onCpu: null, inFlight: null, dropped: null } });
  });

  test("while listening: the levels the visualization gives, the latency, and the engine with its counts", () => {
    const { c, ctx } = setup();
    c.action("mic");
    c.report({ levels: { bass: 0.5, mid: 0.25, treble: 1, power: 0.9 } });
    expect(panel(ctx, SOURCE_TITLE).stats).toEqual({ source: "Microphone", latencyMs: 42, bass: "0.50", mid: "0.25", treble: "1.00", framesPerSecond: 86 });
    expect(panel(ctx, ANALYSIS_TITLE).stats).toEqual({ engine: "GPU (GLSL)", analysed: 120, onGpu: 118, onCpu: 2, inFlight: 1, dropped: 0 });
  });

  test("the CPU engine's reason is shown", () => {
    const { c, ctx } = setup({ analysis: { ...ANALYSIS, engine: "cpu", reason: "lost" } });
    c.action("mic");
    c.report({ levels: { bass: 0, mid: 0, treble: 0 } });
    expect(panel(ctx, ANALYSIS_TITLE).stats.engine).toBe("CPU (graphics context lost)");
  });

  test("paused: the levels are dashes; after Stop the last latency and counts stay", () => {
    const { c, ctx, sessions } = setup();
    c.action("mic");
    c.report({ levels: { bass: 0.5, mid: 0.5, treble: 0.5 } });
    sessions[0].state = "paused";
    c.report({ levels: { bass: 0.5, mid: 0.5, treble: 0.5 } });
    expect(panel(ctx, SOURCE_TITLE).stats).toMatchObject({ source: "Microphone (paused)", bass: null, mid: null, treble: null, framesPerSecond: null });
    c.action("stop");
    expect(panel(ctx, SOURCE_TITLE).stats).toEqual({ source: NO_SOURCE, latencyMs: 42, bass: null, mid: null, treble: null, framesPerSecond: null });
    expect(panel(ctx, ANALYSIS_TITLE).stats).toMatchObject({ engine: "GPU (GLSL)", analysed: 120 });
  });

  test("the latency is a dash until something has been analysed", () => {
    const { c, ctx } = setup({ analysis: { ...ANALYSIS, analysed: 0, onGpu: 0, onCpu: 0 } });
    c.action("mic");
    c.report({ levels: { bass: 0, mid: 0, treble: 0 } });
    expect(panel(ctx, SOURCE_TITLE).stats.latencyMs).toBeNull();
  });
});
