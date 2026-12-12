// specs/006-sync-audio-visual/contracts/audio-client.md § audioSession.js, revised 2026-12-12 (task T095):
// the session analyses in the browser (framer + analyser) and never talks to the server.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createAudioSession, MIC_CONSTRAINTS, browserAudioDeps } from "../../../studio/audio/audioSession.js";
import { createAudioDeps } from "../../helpers/audioStubs.js";
import { fakeGpuFft } from "../../helpers/fakeGpuFft.js";

const flush = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};
const HOP_S = 512 / 44100;

/**
 * Every microphone frame that has arrived. Microphone frames are due on arrival, and the fake context's time stays
 * at 0, so taking them "now" returns them all. A far-future time would not: the clock's catch-up rule collapses
 * frames more than 0.5 s overdue to the newest one (syncClock.test.js).
 */
const takeArrived = (session) => session.takeDue();

let realWebSocket;
beforeEach(() => {
  realWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = vi.fn(); // SC-016: nothing may open one
});
afterEach(() => {
  expect(globalThis.WebSocket).not.toHaveBeenCalled();
  globalThis.WebSocket = realWebSocket;
});

/** A microphone session, started. `gpu` (a fake GLSL engine) is used when given. */
async function playingMic({ deps: depOptions, gpu = null, session: sessionOptions = {} } = {}) {
  const env = createAudioDeps(depOptions);
  if (gpu) env.deps.createGpuFft = vi.fn(() => gpu);
  const states = [];
  const drops = [];
  const session = createAudioSession({
    kind: "mic",
    deps: env.deps,
    analysisGpu: gpu ? {} : null,
    onState: (s, info) => states.push([s, info]),
    onDrop: (d) => drops.push(d),
    ...sessionOptions,
  });
  await session.start();
  return { env, session, states, drops };
}

/** A file session (the code path the studio no longer offers, kept by the session), driven to "playing". */
async function playingFile(options = {}) {
  const env = createAudioDeps(options.deps);
  const states = [];
  const session = createAudioSession({
    kind: "file",
    file: { name: "track.mp3" },
    deps: env.deps,
    timings: { canplayMs: 200, endGraceMs: 20 },
    onState: (s, info) => states.push([s, info]),
    ...options.session,
  });
  const started = session.start();
  await flush();
  env.elements[0].dispatch("canplay");
  await started;
  return { env, session, states };
}

/** Feeds `batches` capture batches of 512 frames at 48 kHz, starting at context frame `from`. */
function capture(env, batches, from = 0, value = 0.1) {
  for (let b = 0; b < batches; b++) env.worklet.emit(new Float32Array(512).fill(value), from + b * 512);
}

describe("start order, with no server", () => {
  test("microphone: context, worklet, microphone, the analysis, then the graph; never a WebSocket", async () => {
    const env = createAudioDeps();
    const order = [];
    env.deps.createGpuFft = vi.fn(() => {
      order.push(["analysis", env.deps.AudioWorkletNode.instances.length]);
      return fakeGpuFft();
    });
    const states = [];
    const session = createAudioSession({ kind: "mic", deps: env.deps, analysisGpu: {}, onState: (s) => states.push(s) });
    await session.start();
    expect(env.context.audioWorklet.modules).toEqual(["capture.worklet.js"]);
    expect(env.deps.getUserMedia).toHaveBeenCalledWith(MIC_CONSTRAINTS);
    expect(order).toEqual([["analysis", 0]]); // created before the capture node exists
    expect(env.deps.AudioWorkletNode.instances).toHaveLength(1);
    expect(states).toEqual(["preparing", "playing"]);
    expect(session.state).toBe("playing");
  });

  test("file: play() comes after the analysis is ready; no 'connecting' state any more", async () => {
    const { env, session, states } = await playingFile();
    expect(env.elements[0].playCalls).toBe(1);
    expect(states.map(([s]) => s)).toEqual(["preparing", "playing"]);
    expect(session.analysis).toMatchObject({ engine: "cpu", reason: "no-gpu" });
  });

  test("an AudioContext created earlier (inside a click) is used", async () => {
    const env = createAudioDeps();
    const pre = new env.deps.AudioContext();
    const session = createAudioSession({ kind: "mic", deps: env.deps, audioContext: pre });
    await session.start();
    expect(env.deps.AudioContext.instances).toEqual([pre]);
    session.stop();
  });

  test("the real deps have no WebSocket and no server address, and name the GLSL engine factory", () => {
    const deps = browserAudioDeps();
    expect(Object.keys(deps).sort()).toEqual(["AudioContext", "AudioWorkletNode", "createAudioElement", "createGpuFft", "createObjectURL", "getUserMedia", "isSecureContext", "now", "revokeObjectURL", "workletUrl"]);
  });
});

describe("analysis in the browser", () => {
  test("48 kHz batches are resampled and cut into windows: one feature frame per window, at f·512/44100", async () => {
    const { env, session } = await playingMic();
    capture(env, 10); // 5120 frames at 48 kHz → about 4704 at 44.1 kHz → 9 windows
    const frames = takeArrived(session);
    expect(frames).toHaveLength(9);
    frames.forEach((f, i) => expect(f.timestamp).toBeCloseTo(i * HOP_S, 9));
    expect(frames[0]).toHaveProperty("voiceActive");
    expect(session.analysis).toMatchObject({ engine: "cpu", reason: "no-gpu", analysed: 9, onCpu: 9, onGpu: 0 });
  });

  test("with the GLSL engine, spectra are dispatched and read back on pump()", async () => {
    const gpu = fakeGpuFft({ completeAfter: 1 });
    const { env, session } = await playingMic({ gpu });
    expect(env.deps.createGpuFft).toHaveBeenCalledWith({}, expect.objectContaining({ fftSize: 1024 }));
    capture(env, 10);
    expect(takeArrived(session)).toEqual([]);
    session.pump(); // dispatch
    session.pump(); // read back
    expect(takeArrived(session)).toHaveLength(9);
    expect(session.analysis).toMatchObject({ engine: "gpu", reason: null, onGpu: 9, onCpu: 0 });
    expect(session.store.meta.engine).toBe("gpu-glsl");
  });

  test("force: 'cpu' (?fft=cpu) is passed to the analyser", async () => {
    const gpu = fakeGpuFft();
    const { session } = await playingMic({ gpu, session: { force: "cpu" } });
    expect(session.analysis).toMatchObject({ engine: "cpu", reason: "forced" });
    expect(gpu.selfTestCalls).toBe(0);
  });

  test("the store says which engines produced the frames: cpu, then mixed after a lost context", async () => {
    const cpuOnly = await playingMic();
    capture(cpuOnly.env, 4);
    expect(cpuOnly.session.store.meta.engine).toBe("cpu");

    const gpu = fakeGpuFft({ completeAfter: 1 });
    const { env, session } = await playingMic({ gpu });
    capture(env, 4);
    session.pump();
    session.pump();
    gpu.lose();
    capture(env, 4, 4 * 512);
    expect(session.analysis.reason).toBe("lost");
    expect(session.store.meta.engine).toBe("mixed");
    const frames = takeArrived(session);
    frames.forEach((f, i) => expect(f.timestamp).toBeCloseTo(i * HOP_S, 9)); // no gap, no repeat
  });

  test("frames the analyser drops (more than 2 s behind) shift later timestamps and are reported", async () => {
    const gpu = fakeGpuFft({ completeAfter: 1 });
    const { env, session, drops } = await playingMic({ gpu }); // the fake clock never advances: no CPU takeover
    capture(env, 200); // about 183 windows, none read back: the oldest are dropped
    expect(drops.length).toBeGreaterThan(0);
    const dropped = drops.reduce((n, d) => n + (d.frames ?? 0), 0);
    expect(session.analysis.dropped).toBe(dropped);
    for (let i = 0; i < 10; i++) session.pump();
    const frames = takeArrived(session);
    expect(frames[0].timestamp).toBeCloseTo(dropped * HOP_S, 9);
  });

  test("microphone frames are due as soon as they arrive, and the latency is measured", async () => {
    const { env, session } = await playingMic();
    env.context.currentTime = 0.1;
    capture(env, 3, 0);
    expect(session.takeDue(0.1).length).toBeGreaterThan(0);
    expect(session.latencyMs).toBeGreaterThan(0);
  });

  test("the session never creates an AnalyserNode (the stub throws if it does)", async () => {
    const { env, session } = await playingMic();
    capture(env, 10);
    takeArrived(session);
    expect(session.state).toBe("playing");
  });
});

describe("the file path (kept in the session, not offered by the studio)", () => {
  test("the file goes to the capture worklet and, through a 0.12 s delay, to the speakers; the worklet's output is muted", async () => {
    const { env } = await playingFile();
    const ctx = env.context;
    const [src] = ctx.nodes("mediaElementSource");
    const [delay] = ctx.nodes("delay");
    expect(src.connections).toContain(env.worklet);
    expect(src.connections).toContain(delay);
    expect(delay.delayTime.value).toBe(0.12);
    expect(delay.connections[0].connections).toContain(ctx.destination);
    const mute = env.worklet.connections[0];
    expect(mute.gain.value).toBe(0);
    expect(env.worklet.name).toBe("sva-capture");
  });

  test("frames are released at their centre time + D", async () => {
    const { env, session } = await playingFile();
    capture(env, 4, 0);
    expect(session.takeDue(0.1)).toEqual([]);
    expect(session.takeDue(0.12 + 0.0001).map((f) => f.timestamp)).toEqual([0]);
  });

  test("the end of the file stops the session (reason 'ended') after a short grace", async () => {
    const { env, session, states } = await playingFile();
    capture(env, 6);
    env.elements[0].dispatch("ended");
    await new Promise((r) => setTimeout(r, 40));
    expect(session.state).toBe("stopped");
    expect(states.at(-1)[1].reason).toBe("ended");
  });

  test("a file that ends before one window (1024 samples) was analysed: too-short", async () => {
    const { env, session } = await playingFile();
    capture(env, 1); // about 470 samples
    env.elements[0].dispatch("ended");
    await new Promise((r) => setTimeout(r, 40));
    expect(session.info.error.code).toBe("too-short");
  });

  test("a browser that refuses play() without a fresh click leaves it paused, waiting for Play", async () => {
    const { session } = await playingFile({ deps: { playRejects: "NotAllowedError" } });
    expect(session.state).toBe("paused");
    expect(session.info.needsGesture).toBe(true);
  });
});

describe("pause, play and stop", () => {
  test("pause() suspends the microphone; play() continues the same stream, with no reset", async () => {
    const { env, session } = await playingMic();
    capture(env, 4); // about 3 windows
    const before = takeArrived(session).length;
    session.pause();
    expect(env.context.state).toBe("suspended");
    expect(session.state).toBe("paused");
    capture(env, 4, 4 * 512); // nothing is analysed while paused
    expect(takeArrived(session)).toEqual([]);
    await session.play();
    expect(env.context.state).toBe("running");
    capture(env, 8, 8 * 512);
    const after = takeArrived(session);
    expect(after.length).toBeGreaterThan(0);
    expect(after[0].timestamp).toBeCloseTo(before * HOP_S, 9);
  });

  test("stop() releases everything once, destroys the analysis, and keeps the data for Download data", async () => {
    const gpu = fakeGpuFft();
    const { env, session } = await playingMic({ gpu });
    capture(env, 4);
    session.pump();
    session.pump();
    session.stop();
    session.stop();
    expect(env.deps.getUserMedia.stream.tracks.every((t) => t.stopped)).toBe(true);
    expect(env.context.state).toBe("closed");
    expect(env.worklet.disconnected).toBe(true);
    expect(gpu.destroyed).toBe(true);
    expect(session.takeDue(100)).toEqual([]);
    expect(session.store.size()).toBeGreaterThan(0);
    expect(session.analysis).toMatchObject({ engine: "gpu" });
  });
});

describe("failures", () => {
  test.each([
    ["an insecure page", { secure: false }, "mic-insecure"],
    ["a refused permission", { mic: "NotAllowedError" }, "mic-denied"],
    ["no microphone", { mic: "NotFoundError" }, "mic-missing"],
    ["impossible constraints", { mic: "OverconstrainedError" }, "mic-missing"],
    ["a worklet that will not load", { failWorklet: true }, "unsupported"],
    ["no AudioWorkletNode", { noWorklet: true }, "unsupported"],
  ])("%s fails with %s, before any analysis is created", async (_, options, code) => {
    const env = createAudioDeps(options);
    env.deps.createGpuFft = vi.fn(() => fakeGpuFft());
    const session = createAudioSession({ kind: "mic", deps: env.deps, analysisGpu: {} });
    await session.start();
    expect(session.state).toBe("failed");
    expect(session.info.error.code).toBe(code);
    expect(env.deps.createGpuFft).not.toHaveBeenCalled();
    if (code === "mic-insecure") expect(env.deps.getUserMedia).not.toHaveBeenCalled();
  });

  test("retry() after a refused microphone asks again", async () => {
    const env = createAudioDeps({ mic: "NotAllowedError" });
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    await session.start();
    expect(session.info.error.code).toBe("mic-denied");
    await session.retry();
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(2);
    expect(session.info.error.code).toBe("mic-denied");
  });

  test("an <audio> error, or no canplay in time: undecodable", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "file", file: { name: "a.txt" }, deps: env.deps });
    const started = session.start();
    await flush();
    env.elements[0].dispatch("error");
    await started;
    expect(session.info.error.code).toBe("undecodable");
    expect(env.deps.revokeObjectURL).toHaveBeenCalled();

    const env2 = createAudioDeps();
    const late = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env2.deps, timings: { canplayMs: 30 } });
    await late.start();
    expect(late.info.error.code).toBe("undecodable");
  });
});

test("the microphone constraints turn the browser's voice processing off", () => {
  expect(MIC_CONSTRAINTS).toEqual({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
});
