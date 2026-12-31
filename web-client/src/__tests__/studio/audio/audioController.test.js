// specs/006-sync-audio-visual/contracts/audio-client.md § audioController.js (task T099; revised 2026-12-13, task
// T162): the actions, session lifecycle, messages, notices, Download data and the two panels both Sync Audio Visual
// visualizations share. The second panel is the /fft connection's again: requests sent and responses received.
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("../../../studio/core/exportFile.js", async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: vi.fn() }));

import {
  createAudioController,
  NO_SOURCE,
  SOURCE_TITLE,
  CONNECTION_TITLE,
  SOURCE_NOTE,
  CONNECTION_NOTE,
  NOT_CONNECTED,
  SKIPPED_NOTE,
  NO_DATA_NOTE,
  GESTURE_TEXT,
} from "../../../studio/audio/audioController.js";
import { downloadBlob } from "../../../studio/core/exportFile.js";
import { messageFor } from "../../../studio/audio/messages.js";
import { createFeatureStore } from "../../../studio/audio/featureStore.js";
import { demoFrame } from "../../../studio/audio/demo.js";
import { VOICE_GATE_DB } from "../../../studio/audio/features.js";

const REQUESTS = { sent: 120, received: 114, waiting: 6, dropped: 0 };
const frame = (o = {}) => ({ timestamp: 0, spectrum: new Array(32).fill(0.5), bass: 0.8, mid: 0.8, treble: 0.5, power: 0.8, centroid: 1000, onset: false, voice: 0.8, voiceActive: true, voiceOnset: false, ...o });

function setup({ supported = true, requests = REQUESTS, now } = {}) {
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
    reportDetails: vi.fn(),
    reportNotice: vi.fn(),
    showMessage: vi.fn(),
    clearMessage: vi.fn(),
    requestPlay: vi.fn(),
  };
  const deps = supported ? { AudioContext: class {}, AudioWorkletNode: class {}, WebSocket: class {} } : { AudioContext: class {} };
  const onSourceChange = vi.fn();
  const c = createAudioController({ ctx, deps, createSession, now, onSourceChange });
  return { c, ctx, sessions, createSession, deps, onSourceChange };
}

const panel = (ctx, title) => ctx.reportDetails.mock.calls.filter(([d]) => d?.title === title).at(-1)?.[0];

afterEach(() => vi.clearAllMocks());

describe("actions", () => {
  test("Microphone starts a microphone session with the browser deps, and asks the studio to play", () => {
    const { c, sessions, ctx, deps, onSourceChange } = setup();
    c.action("mic");
    expect(sessions).toHaveLength(1);
    expect(sessions[0].opts).toMatchObject({ kind: "mic", deps });
    expect(Object.keys(sessions[0].opts).sort()).toEqual(["deps", "kind", "onDrop", "onState", "voiceGate"]);
    expect(sessions[0].start).toHaveBeenCalled();
    expect(ctx.requestPlay).toHaveBeenCalled();
    expect(onSourceChange).toHaveBeenCalled();
    expect(c.active).toBe(true);
    c.action("file"); // there is no other source
    expect(sessions).toHaveLength(1);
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

  test("a session that is connecting counts as active", () => {
    const { c, sessions } = setup();
    c.action("mic");
    sessions[0].state = "connecting";
    expect(c.active).toBe(true);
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

test("the gate of the voice detector reaches every session, also while one runs (specs/007 FR-026)", () => {
  const { c, sessions } = setup();
  c.action("mic");
  expect(sessions[0].opts.voiceGate()).toBe(VOICE_GATE_DB);
  c.setVoiceGate(-55);
  expect(sessions[0].opts.voiceGate()).toBe(-55);
  c.action("mic");
  expect(sessions[1].opts.voiceGate()).toBe(-55);
  expect(setup().c).not.toBe(c);
});

describe("frames, once per animation frame", () => {
  test("a playing session's due frames are taken once until endFrame()", () => {
    const { c, sessions } = setup();
    c.action("mic");
    const s = sessions[0];
    s.queue.push(frame());
    expect(c.takeFrames({}, 1)).toEqual({ frames: [frame()], demo: false });
    expect(c.takeFrames({}, 1)).toEqual({ frames: [], demo: false }); // a second step in the same frame
    expect(s.takeDue).toHaveBeenCalledTimes(1);
    c.endFrame();
    c.takeFrames({}, 1);
    expect(s.takeDue).toHaveBeenCalledTimes(2);
  });

  test("there is nothing to pump: the server analyses, and spectra arrive on their own", () => {
    const { c } = setup();
    expect(c.pump).toBeUndefined();
  });

  test("a paused or connecting session gives no frames", () => {
    const { c, sessions } = setup();
    c.action("mic");
    sessions[0].queue.push(frame());
    sessions[0].state = "paused";
    expect(c.takeFrames({}, 1).frames).toEqual([]);
    c.endFrame();
    sessions[0].state = "connecting";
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

  test.each(["unreachable", "busy", "lost"])("the server's failure %s shows its message with Try again", (code) => {
    const { c, sessions, ctx } = setup();
    c.action("mic");
    sessions[0].opts.onState("failed", { error: { code } });
    const msg = ctx.showMessage.mock.calls.at(-1)[0];
    expect(msg).toMatchObject({ text: messageFor(code).text, actionLabel: "Try again" });
    msg.onAction();
    expect(ctx.requestPlay).toHaveBeenCalled();
    expect(sessions[0].retry).toHaveBeenCalled();
  });

  test.each(["mic-insecure", "refused"])("a failure that retrying cannot fix (%s) has no button", (code) => {
    const { c, sessions, ctx } = setup();
    c.action("mic");
    sessions[0].opts.onState("failed", { error: { code } });
    expect(ctx.showMessage.mock.calls.at(-1)[0]).toEqual({ text: messageFor(code).text });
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

  test("the server's drop notices show a short note at most once every 10 s", () => {
    let t = 0;
    const { c, sessions, ctx } = setup({ now: () => t });
    c.action("mic");
    sessions[0].opts.onDrop({ type: "drop", where: "output", frames: 3 });
    sessions[0].opts.onDrop({ type: "drop", where: "input", bytes: 2048 });
    t = 9000;
    sessions[0].opts.onDrop({ type: "drop", where: "output", frames: 1 });
    t = 10001;
    sessions[0].opts.onDrop({ type: "drop", where: "output", frames: 1 });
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
    store.append(frame());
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
  test("before any session: the Microphone panel says to press Microphone, and the WebSocket panel 'not connected'", () => {
    const { ctx } = setup();
    expect(CONNECTION_TITLE).toBe("WebSocket /fft (PCM)");
    expect(panel(ctx, SOURCE_TITLE)).toEqual({
      slot: "controls",
      title: SOURCE_TITLE,
      note: SOURCE_NOTE,
      stats: { source: NO_SOURCE, latencyMs: null, bass: null, mid: null, treble: null, framesPerSecond: null },
    });
    expect(panel(ctx, CONNECTION_TITLE)).toEqual({
      title: CONNECTION_TITLE,
      note: CONNECTION_NOTE,
      stats: { connection: NOT_CONNECTED, requestsSent: null, responsesReceived: null, waiting: null, waitingMs: null, dropped: null },
    });
    // Each panel says in one line what its numbers are.
    expect(SOURCE_NOTE).toMatch(/0 to 1/);
    expect(CONNECTION_NOTE).toMatch(/server/);
  });

  test("while listening: the levels the visualization gives, the latency, and the requests and responses on /fft", () => {
    const { c, ctx } = setup();
    c.action("mic");
    c.report({ levels: { bass: 0.5, mid: 0.25, treble: 1, power: 0.9 } });
    expect(panel(ctx, SOURCE_TITLE).stats).toEqual({ source: "Microphone", latencyMs: 42, bass: "0.50", mid: "0.25", treble: "1.00", framesPerSecond: 86 });
    expect(panel(ctx, CONNECTION_TITLE).stats).toEqual({
      connection: "open",
      requestsSent: 120,
      responsesReceived: 114,
      waiting: 6,
      waitingMs: 70, // 6 chunks × 11.6 ms
      dropped: 0,
    });
  });

  test("the connection follows the session: connecting, open (paused), failed, then closed after Stop with the last counts", () => {
    const { c, ctx, sessions } = setup();
    c.action("mic");
    const s = sessions[0];
    s.state = "connecting";
    c.report();
    expect(panel(ctx, SOURCE_TITLE).stats.source).toBe("Microphone (connecting)");
    expect(panel(ctx, CONNECTION_TITLE).stats.connection).toBe("connecting");
    s.state = "paused";
    c.report({ levels: { bass: 0.5, mid: 0.5, treble: 0.5 } });
    expect(panel(ctx, SOURCE_TITLE).stats).toMatchObject({ source: "Microphone (paused)", bass: null, mid: null, treble: null, framesPerSecond: null });
    expect(panel(ctx, CONNECTION_TITLE).stats.connection).toBe("open (paused)");
    s.state = "failed";
    c.report();
    expect(panel(ctx, CONNECTION_TITLE).stats.connection).toBe("failed");
    s.state = "playing";
    s.requests = { sent: 300, received: 298, waiting: 2, dropped: 1 };
    c.action("stop");
    expect(panel(ctx, SOURCE_TITLE).stats).toEqual({ source: NO_SOURCE, latencyMs: 42, bass: null, mid: null, treble: null, framesPerSecond: null });
    expect(panel(ctx, CONNECTION_TITLE).stats).toEqual({ connection: "closed", requestsSent: 300, responsesReceived: 298, waiting: 2, waitingMs: 23, dropped: 1 });
  });

  test("a new session starts its own counts, and its latency is a dash again", () => {
    const { c, ctx, sessions } = setup({ requests: { sent: 0, received: 0, waiting: 0, dropped: 0 } }); // as a real session starts
    c.action("mic");
    sessions[0].requests = { sent: 500, received: 500, waiting: 0, dropped: 0 };
    c.report();
    expect(panel(ctx, SOURCE_TITLE).stats.latencyMs).toBe(42);
    c.action("stop");
    c.action("mic");
    c.report();
    expect(panel(ctx, CONNECTION_TITLE).stats).toMatchObject({ connection: "open", requestsSent: 0, responsesReceived: 0 });
    expect(panel(ctx, SOURCE_TITLE).stats.latencyMs).toBeNull();
  });

  test("the latency is a dash until the first response arrives", () => {
    const { c, ctx } = setup({ requests: { sent: 4, received: 0, waiting: 4, dropped: 0 } });
    c.action("mic");
    c.report({ levels: { bass: 0, mid: 0, treble: 0 } });
    expect(panel(ctx, CONNECTION_TITLE).stats).toMatchObject({ connection: "open", requestsSent: 4, responsesReceived: 0 });
    expect(panel(ctx, SOURCE_TITLE).stats.latencyMs).toBeNull();
  });
});
