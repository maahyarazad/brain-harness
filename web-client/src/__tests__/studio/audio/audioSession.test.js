// specs/006-sync-audio-visual/contracts/audio-client.md § audioSession.js (task T043: the file path)
import { describe, expect, test, vi } from "vitest";
import { createAudioSession, MIC_CONSTRAINTS } from "../../../studio/audio/audioSession.js";
import { createAudioDeps } from "../../helpers/audioStubs.js";

const flush = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};
const raw = () => new Float32Array(513);
const HOP_S = 512 / 44100;

/** Starts a file session and drives it to "playing". */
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
  await flush();
  env.socket.handshake();
  await started;
  return { env, session, states };
}

/** Feeds `batches` capture batches of 512 frames at 48 kHz, starting at context frame `from`. */
function capture(env, batches, from = 0, value = 0.1) {
  for (let b = 0; b < batches; b++) env.worklet.emit(new Float32Array(512).fill(value), from + b * 512);
}

describe("start order", () => {
  test("context, worklet, file ready, /fft config, graph, then play — never play before config", async () => {
    const env = createAudioDeps();
    const states = [];
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps, onState: (s) => states.push(s) });
    const started = session.start();
    expect(env.deps.AudioContext.instances).toHaveLength(1); // created synchronously, inside the click
    await flush();
    expect(env.context.audioWorklet.modules).toEqual(["capture.worklet.js"]);
    expect(env.elements[0].src).toBe("blob:fake");
    expect(env.deps.WebSocket.instances).toHaveLength(0);
    env.elements[0].dispatch("canplay");
    await flush();
    expect(env.socket.url).toBe("ws://test/fft?format=pcm");
    expect(env.elements[0].playCalls).toBe(0);
    env.socket.handshake();
    await started;
    expect(env.elements[0].playCalls).toBe(1);
    expect(states).toEqual(["preparing", "connecting", "playing"]);
    expect(session.state).toBe("playing");
  });

  test("an AudioContext created earlier (inside the file-picker click) is used", async () => {
    const env = createAudioDeps();
    const pre = new env.deps.AudioContext();
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps, audioContext: pre });
    session.start();
    await flush();
    expect(env.deps.AudioContext.instances).toEqual([pre]);
    session.stop();
  });
});

describe("the graph", () => {
  test("the file goes to the capture worklet and, through a 0.25 s delay, to the speakers; the worklet's output is muted", async () => {
    const { env } = await playingFile();
    const ctx = env.context;
    const [src] = ctx.nodes("mediaElementSource");
    const [delay] = ctx.nodes("delay");
    expect(src.connections).toContain(env.worklet);
    expect(src.connections).toContain(delay);
    expect(delay.delayTime.value).toBe(0.25);
    const heard = delay.connections[0];
    expect(heard.connections).toContain(ctx.destination);
    const mute = env.worklet.connections[0];
    expect(mute.gain.value).toBe(0);
    expect(mute.connections).toContain(ctx.destination);
    expect(env.worklet.name).toBe("sva-capture");
  });
});

describe("streaming", () => {
  test("48 kHz batches are resampled and sent as 512-sample (2048-byte) chunks", async () => {
    const { env } = await playingFile();
    capture(env, 10); // 5120 frames at 48 kHz → about 4704 at 44.1 kHz → 9 whole chunks
    expect(env.socket.sent.length).toBe(9);
    for (const b of env.socket.sent) expect(b.byteLength).toBe(2048);
  });

  test("spectra become feature frames with timestamps f·512/44100, released at their centre time + D", async () => {
    const { env, session } = await playingFile();
    capture(env, 1, 0);
    for (let i = 0; i < 3; i++) env.socket.deliverBinary(raw());
    expect(session.takeDue(0.2)).toEqual([]);
    const first = session.takeDue(0.25 + 0.0001);
    expect(first.map((f) => f.timestamp)).toEqual([0]);
    const rest = session.takeDue(0.25 + 2 * HOP_S + 0.0001);
    expect(rest.map((f) => f.timestamp)).toEqual([HOP_S, 2 * HOP_S].map((t) => expect.closeTo(t, 9)));
    expect(rest[0]).toMatchObject({ bass: 0, mid: 0, treble: 0, onset: false });
  });

  test("frames arriving late raise D, ramping the DelayNode over 0.3 s", async () => {
    const { env, session } = await playingFile();
    capture(env, 1, 0);
    env.context.currentTime = 5; // every frame arrives seconds after it was due
    for (let i = 0; i < 30; i++) env.socket.deliverBinary(raw());
    const [delay] = env.context.nodes("delay");
    const ramp = delay.delayTime.calls.find((c) => c[0] === "ramp");
    expect(ramp).toEqual(["ramp", 1, expect.closeTo(5.3, 9)]);
    expect(session.delay).toBe(1);
  });
});

describe("pause, play, end, stop", () => {
  test("pause() pauses the <audio> and stops sending; play() resumes it", async () => {
    const { env, session } = await playingFile();
    session.pause();
    expect(env.elements[0].paused).toBe(true);
    expect(session.state).toBe("paused");
    capture(env, 4);
    expect(env.socket.sent).toHaveLength(0);
    await session.play();
    expect(env.elements[0].playCalls).toBe(2);
    expect(session.state).toBe("playing");
    capture(env, 4, 10000);
    expect(env.socket.sent.length).toBeGreaterThan(0);
  });

  test("the end of the file stops the session (reason 'ended') after a short grace", async () => {
    const { env, session, states } = await playingFile();
    capture(env, 6);
    env.elements[0].dispatch("ended");
    await new Promise((r) => setTimeout(r, 40));
    expect(session.state).toBe("stopped");
    expect(states.at(-1)[1].reason).toBe("ended");
  });

  test("stop() releases everything, once", async () => {
    const { env, session } = await playingFile();
    session.stop();
    session.stop();
    expect(env.deps.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(env.context.state).toBe("closed");
    expect(env.socket.closedWith.code).toBe(1000);
    expect(env.worklet.disconnected).toBe(true);
    expect(env.elements[0].removedSrc).toBe(true);
    expect(session.takeDue(100)).toEqual([]);
  });
});

describe("connection loss and the idle limit", () => {
  test("a 1011 while playing pauses the music and fails with 'lost'; retry() continues from the same point", async () => {
    const { env, session } = await playingFile();
    env.elements[0].currentTime = 12.5;
    env.socket.serverClose(1011, "analysis stopped");
    expect(env.elements[0].paused).toBe(true);
    expect(session.state).toBe("failed");
    expect(session.info.error.code).toBe("lost");
    const retried = session.retry();
    await flush();
    env.socket.handshake();
    await retried;
    expect(session.state).toBe("playing");
    expect(env.deps.WebSocket.instances).toHaveLength(2);
    capture(env, 1, 99999);
    env.socket.deliverBinary(raw());
    const [frame] = session.takeDue(1e9);
    expect(frame.timestamp).toBeCloseTo(12.5, 9);
  });

  test("an idle close while paused reconnects quietly on play()", async () => {
    const { env, session, states } = await playingFile();
    session.pause();
    env.socket.serverClose(1000, "idle");
    expect(session.state).toBe("paused");
    const resumed = session.play();
    await flush();
    expect(env.deps.WebSocket.instances).toHaveLength(2);
    env.socket.handshake();
    await resumed;
    expect(session.state).toBe("playing");
    expect(states.some(([s]) => s === "failed")).toBe(false);
  });

  test("a browser that refuses play() without a fresh click leaves it paused, waiting for Play", async () => {
    const env = createAudioDeps({ playRejects: "NotAllowedError" });
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps });
    const started = session.start();
    await flush();
    env.elements[0].dispatch("canplay");
    await flush();
    env.socket.handshake();
    await started;
    expect(session.state).toBe("paused");
    expect(session.info.needsGesture).toBe(true);
  });
});

describe("FR-016: no analysis in the browser", () => {
  test("the session never creates an AnalyserNode (the stub throws if it does)", async () => {
    const { env, session } = await playingFile();
    capture(env, 10);
    for (let i = 0; i < 5; i++) env.socket.deliverBinary(raw());
    session.takeDue(1e9);
    expect(session.state).toBe("playing");
  });
});

test("the microphone constraints turn the browser's voice processing off", () => {
  expect(MIC_CONSTRAINTS).toEqual({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  expect(vi).toBeDefined();
});

// ---- the microphone (task T055) ----

async function playingMic(options = {}) {
  const env = createAudioDeps(options);
  const states = [];
  const session = createAudioSession({ kind: "mic", deps: env.deps, onState: (s, info) => states.push([s, info]) });
  const started = session.start();
  await flush();
  env.socket?.handshake();
  await started;
  return { env, session, states };
}

describe("microphone sessions", () => {
  test("getUserMedia without voice processing; the mic feeds only the capture worklet, never the speakers", async () => {
    const { env, session } = await playingMic();
    expect(env.deps.getUserMedia.constraints).toEqual(MIC_CONSTRAINTS);
    expect(session.state).toBe("playing");
    const [src] = env.context.nodes("mediaStreamSource");
    expect(src.connections).toEqual([env.worklet]);
    expect(env.context.nodes("delay")).toHaveLength(0);
  });

  test("frames are due as soon as they arrive, and the latency is measured", async () => {
    const { env, session } = await playingMic();
    capture(env, 1, 0);
    env.context.currentTime = 0.1;
    env.socket.deliverBinary(raw());
    expect(session.takeDue(0.1)).toHaveLength(1);
    expect(session.latencyMs).toBeGreaterThan(0);
  });

  test("pause() suspends the context so nothing is sent; play() resumes it", async () => {
    const { env, session } = await playingMic();
    session.pause();
    expect(env.context.state).toBe("suspended");
    capture(env, 4);
    expect(env.socket.sent).toHaveLength(0);
    await session.play();
    expect(env.context.state).toBe("running");
    expect(session.state).toBe("playing");
  });

  test("stop() stops every microphone track (the browser's indicator turns off)", async () => {
    const { env, session } = await playingMic();
    session.stop();
    expect(env.deps.getUserMedia.stream.tracks.every((t) => t.stopped)).toBe(true);
  });

  test.each([
    ["an insecure page", { secure: false }, "mic-insecure"],
    ["a refused permission", { mic: "NotAllowedError" }, "mic-denied"],
    ["no microphone", { mic: "NotFoundError" }, "mic-missing"],
    ["impossible constraints", { mic: "OverconstrainedError" }, "mic-missing"],
  ])("%s fails with %s", async (_, options, code) => {
    const env = createAudioDeps(options);
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    await session.start();
    expect(session.state).toBe("failed");
    expect(session.info.error.code).toBe(code);
    if (code === "mic-insecure") expect(env.deps.getUserMedia).not.toHaveBeenCalled();
    expect(env.deps.WebSocket.instances).toHaveLength(0);
  });
});

// ---- failures (task T065) ----

describe("failures before anything plays", () => {
  test.each([
    ["a worklet that will not load", { failWorklet: true }],
    ["no AudioWorkletNode", { noWorklet: true }],
  ])("%s: unsupported", async (_, options) => {
    const env = createAudioDeps(options);
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps });
    await session.start();
    expect(session.info.error.code).toBe("unsupported");
  });

  test("an <audio> error: undecodable, and nothing is sent", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "file", file: { name: "a.txt" }, deps: env.deps });
    const started = session.start();
    await flush();
    env.elements[0].dispatch("error");
    await started;
    expect(session.info.error.code).toBe("undecodable");
    expect(env.deps.WebSocket.instances).toHaveLength(0);
    expect(env.deps.revokeObjectURL).toHaveBeenCalled();
  });

  test("no canplay within the limit: undecodable", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps, timings: { canplayMs: 30 } });
    await session.start();
    expect(session.info.error.code).toBe("undecodable");
  });

  test("a file that ends before one window (1024 samples) was sent: too-short", async () => {
    const { env, session } = await playingFile();
    capture(env, 1); // about 470 samples
    env.elements[0].dispatch("ended");
    await new Promise((r) => setTimeout(r, 40));
    expect(session.info.error.code).toBe("too-short");
  });

  test("the server cannot be reached: unreachable, and the music never starts", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps });
    const started = session.start();
    await flush();
    env.elements[0].dispatch("canplay");
    await flush();
    env.socket.failToConnect();
    await started;
    expect(session.info.error.code).toBe("unreachable");
    expect(env.elements[0]?.playCalls ?? 0).toBe(0);
  });

  test("the server is full: busy; retry() starts again from the beginning", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps });
    const started = session.start();
    await flush();
    env.elements[0].dispatch("canplay");
    await flush();
    env.socket.open();
    env.socket.serverClose(1013, "too many connections");
    await started;
    expect(session.info.error.code).toBe("busy");
    const again = session.retry();
    await flush();
    env.elements.at(-1).dispatch("canplay");
    await flush();
    env.socket.handshake();
    await again;
    expect(session.state).toBe("playing");
    expect(env.deps.AudioContext.instances).toHaveLength(2);
  });
});

// ---- request and response counts (the readout under the picture) ----

describe("requests and responses on /fft", () => {
  test("counts chunks sent, spectra received, what is still waiting, and what was dropped", async () => {
    const { env, session } = await playingMic();
    expect(session.requests).toEqual({ sent: 0, received: 0, waiting: 0, dropped: 0 });
    capture(env, 10); // 48 kHz → 9 chunks of 512 at 44.1 kHz
    expect(session.requests).toMatchObject({ sent: 9, received: 0, waiting: 9 });
    for (let i = 0; i < 6; i++) env.socket.deliverBinary(raw());
    expect(session.requests).toEqual({ sent: 9, received: 6, waiting: 3, dropped: 0 });
    env.socket.bufferedAmount = 1e6; // backed up: the next chunks are dropped here, not sent
    capture(env, 3, 10 * 512);
    expect(session.requests.sent).toBe(9);
    expect(session.requests.dropped).toBeGreaterThan(0);
    env.socket.bufferedAmount = 0;
    const droppedHere = session.requests.dropped;
    env.socket.deliverText({ type: "drop", where: "input", bytes: 2048 }); // the server dropped one chunk
    env.socket.deliverText({ type: "drop", where: "output", frames: 2 }); // and skipped two spectra
    expect(session.requests.dropped).toBe(droppedHere + 3);
    expect(session.requests.waiting).toBe(0); // 9 sent = 6 received + 3 dropped by the server
  });
});
