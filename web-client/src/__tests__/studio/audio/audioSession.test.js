// specs/006-sync-audio-visual/contracts/audio-client.md § audioSession.js (tasks T043, T055, T065; revised
// 2026-12-13, task T161): the session streams the microphone to /fft as raw PCM, one hop per message, and turns
// the server's spectra into feature frames. The page never analyses audio itself.
import { describe, expect, test } from "vitest";
import { createAudioSession, MIC_CONSTRAINTS, browserAudioDeps } from "../../../studio/audio/audioSession.js";
import { createAudioDeps } from "../../helpers/audioStubs.js";
import { spectraFor } from "../../helpers/softVoice.js";

const flush = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};
const raw = () => new Float32Array(513);
const HOP_S = 512 / 44100;

/** A microphone session, driven through the server's config to "playing". */
async function playingMic({ deps: depOptions, ...options } = {}) {
  const env = createAudioDeps(depOptions);
  const states = [];
  const drops = [];
  const session = createAudioSession({
    kind: "mic",
    deps: env.deps,
    onState: (s, info) => states.push([s, info]),
    onDrop: (d) => drops.push(d),
    ...options,
  });
  const started = session.start();
  await flush();
  env.socket.handshake();
  await started;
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
  test("microphone: context, worklet, microphone, then /fft; the graph is built only after the server's config", async () => {
    const env = createAudioDeps();
    const states = [];
    const session = createAudioSession({ kind: "mic", deps: env.deps, onState: (s) => states.push(s) });
    const started = session.start();
    expect(env.deps.AudioContext.instances).toHaveLength(1); // created synchronously, inside the click
    await flush();
    expect(env.context.audioWorklet.modules).toEqual(["capture.worklet.js"]);
    expect(env.deps.getUserMedia).toHaveBeenCalledWith(MIC_CONSTRAINTS);
    expect(env.deps.WebSocket.instances).toHaveLength(1);
    expect(env.socket.url).toBe("ws://test/fft?format=pcm");
    expect(env.socket.binaryType).toBe("arraybuffer");
    expect(session.state).toBe("connecting");
    expect(env.deps.AudioWorkletNode.instances).toHaveLength(0);
    env.socket.handshake();
    await started;
    expect(env.deps.AudioWorkletNode.instances).toHaveLength(1);
    expect(states).toEqual(["preparing", "connecting", "playing"]);
    expect(session.state).toBe("playing");
  });

  test("the microphone feeds only the capture worklet, never the speakers; the worklet's output is muted", async () => {
    const { env } = await playingMic();
    const [src] = env.context.nodes("mediaStreamSource");
    expect(src.connections).toEqual([env.worklet]);
    expect(env.context.nodes("delay")).toHaveLength(0);
    expect(env.worklet.name).toBe("sva-capture");
    const mute = env.worklet.connections[0];
    expect(mute.gain.value).toBe(0);
    expect(mute.connections).toContain(env.context.destination);
  });

  test("file: context, worklet, file ready, /fft config, graph, then play; never play before the config", async () => {
    const env = createAudioDeps();
    const states = [];
    const session = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env.deps, onState: (s) => states.push(s) });
    const started = session.start();
    await flush();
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
  });

  test("an AudioContext created earlier (inside a click) is used", async () => {
    const env = createAudioDeps();
    const pre = new env.deps.AudioContext();
    const session = createAudioSession({ kind: "mic", deps: env.deps, audioContext: pre });
    session.start();
    await flush();
    expect(env.deps.AudioContext.instances).toEqual([pre]);
    session.stop();
  });

  test("the real deps open a WebSocket to /fft in raw-sample mode, and have no analysis engine", () => {
    const deps = browserAudioDeps();
    expect(Object.keys(deps).sort()).toEqual([
      "AudioContext",
      "AudioWorkletNode",
      "WebSocket",
      "createAudioElement",
      "createObjectURL",
      "fftUrl",
      "getUserMedia",
      "isSecureContext",
      "now",
      "revokeObjectURL",
      "workletUrl",
    ]);
    expect(deps.fftUrl).toMatch(/^wss?:\/\/[^/]+\/fft\?format=pcm$/);
  });
});

describe("streaming to the server", () => {
  test("48 kHz batches are resampled to 44.1 kHz and sent one hop per message: 512 float32 samples, 2048 bytes", async () => {
    const { env } = await playingMic();
    capture(env, 10); // 5120 frames at 48 kHz → about 4704 at 44.1 kHz → 9 whole hops
    expect(env.socket.sent).toHaveLength(9);
    for (const b of env.socket.sent) expect(b.byteLength).toBe(2048);
    expect(new Float32Array(env.socket.sent[3])[100]).toBeCloseTo(0.1, 6);
  });

  test("each spectrum becomes a feature frame, timestamped f·512/44100 and, from the microphone, due on arrival", async () => {
    const { env, session } = await playingMic();
    capture(env, 4, 0);
    env.context.currentTime = 0.1;
    for (let i = 0; i < 3; i++) env.socket.deliverBinary(raw());
    const frames = session.takeDue(0.1);
    expect(frames.map((f) => f.timestamp)).toEqual([0, HOP_S, 2 * HOP_S].map((t) => expect.closeTo(t, 9)));
    expect(frames[0]).toMatchObject({ bass: 0, mid: 0, treble: 0, onset: false, soundActive: false });
    expect(session.latencyMs).toBeGreaterThan(0);
    expect(session.framesReceived).toBe(3);
    expect(session.store.size()).toBe(3);
  });

  test("a sound at −50 dBFS counts only with a lower gate, which may change while it listens", async () => {
    const { room, voice } = spectraFor({ sampleRate: 44100, fftSize: 1024 });
    const heard = async (options, change = () => {}) => {
      const { env, session } = await playingMic(options);
      const frames = [];
      session.onFrame = (f) => frames.push(f.soundActive);
      for (let i = 0; i < 30; i++) env.socket.deliverBinary(room());
      for (let i = 0; i < 10; i++) env.socket.deliverBinary(voice(-50));
      const before = frames.at(-1);
      change();
      for (let i = 0; i < 10; i++) env.socket.deliverBinary(voice(-50));
      return [before, frames.at(-1)];
    };
    expect(await heard({})).toEqual([false, false]);
    let gate = -45;
    expect(await heard({ soundGate: () => gate }, () => (gate = -55))).toEqual([false, true]);
  });

  test("the server's drop notices shift later timestamps exactly, and reach onDrop", async () => {
    const { env, session, drops } = await playingMic();
    capture(env, 10);
    env.socket.deliverBinary(raw()); // frame 0
    env.socket.deliverText({ type: "drop", where: "output", frames: 2 }); // frames 1 and 2 were skipped
    env.socket.deliverBinary(raw()); // frame 3
    env.socket.deliverText({ type: "drop", where: "input", bytes: 2048 }); // one hop of audio was never analysed
    env.socket.deliverBinary(raw()); // frame 4, whose window starts one hop later in the sound
    const stamps = session.takeDue().map((f) => f.timestamp / HOP_S);
    expect(stamps).toEqual([0, 3, 5].map((n) => expect.closeTo(n, 9)));
    expect(drops).toEqual([
      { type: "drop", where: "output", frames: 2 },
      { type: "drop", where: "input", bytes: 2048 },
    ]);
  });

  test("requests and responses: chunks sent, spectra received, what is still waiting, and what was dropped", async () => {
    const { env, session } = await playingMic();
    expect(session.requests).toEqual({ sent: 0, received: 0, waiting: 0, dropped: 0 });
    capture(env, 10); // 9 chunks
    expect(session.requests).toEqual({ sent: 9, received: 0, waiting: 9, dropped: 0 });
    for (let i = 0; i < 6; i++) env.socket.deliverBinary(raw());
    expect(session.requests).toEqual({ sent: 9, received: 6, waiting: 3, dropped: 0 });
    env.socket.bufferedAmount = 1e6; // backed up: the next chunks are dropped here, not sent
    capture(env, 3, 10 * 512);
    expect(session.requests.sent).toBe(9);
    const droppedHere = session.requests.dropped;
    expect(droppedHere).toBeGreaterThan(0);
    env.socket.bufferedAmount = 0;
    env.socket.deliverText({ type: "drop", where: "input", bytes: 2048 }); // the server dropped one chunk
    env.socket.deliverText({ type: "drop", where: "output", frames: 2 }); // and skipped two spectra
    expect(session.requests.dropped).toBe(droppedHere + 3);
    expect(session.requests.waiting).toBe(0); // 9 sent = 6 received + 3 dropped by the server
  });

  test("chunks the page could not send shift later timestamps too, so the picture stays in sync", async () => {
    const { env, session } = await playingMic();
    env.socket.bufferedAmount = 1e6;
    capture(env, 2); // about 1.8 hops: one whole chunk, dropped here
    env.socket.bufferedAmount = 0;
    capture(env, 2, 2 * 512);
    env.socket.deliverBinary(raw()); // the server's frame 0 is the page's second chunk
    const [f] = session.takeDue();
    expect(f.timestamp).toBeCloseTo(HOP_S, 9);
  });

  test("a spectrum of the wrong size ends the session as a lost connection", async () => {
    const { env, session } = await playingMic();
    env.socket.deliverBinary(new Float32Array(100));
    expect(session.state).toBe("failed");
    expect(session.info.error.code).toBe("lost");
  });

  test("the session never creates an AnalyserNode (the stub throws if it does)", async () => {
    const { env, session } = await playingMic();
    capture(env, 10);
    for (let i = 0; i < 5; i++) env.socket.deliverBinary(raw());
    session.takeDue(1e9);
    expect(session.state).toBe("playing");
  });
});

describe("pause, play and stop", () => {
  test("pause() suspends the microphone, so nothing is sent; play() continues on the same connection", async () => {
    const { env, session } = await playingMic();
    capture(env, 4);
    const sent = env.socket.sent.length;
    session.pause();
    expect(env.context.state).toBe("suspended");
    expect(session.state).toBe("paused");
    capture(env, 4, 4 * 512);
    expect(env.socket.sent).toHaveLength(sent);
    await session.play();
    expect(env.context.state).toBe("running");
    expect(session.state).toBe("playing");
    capture(env, 4, 8 * 512);
    expect(env.socket.sent.length).toBeGreaterThan(sent);
    expect(env.deps.WebSocket.instances).toHaveLength(1);
  });

  test("an idle close while paused reconnects quietly on play(), and the timeline continues", async () => {
    const { env, session, states } = await playingMic();
    capture(env, 10); // 9 hops sent
    session.pause();
    env.socket.serverClose(1000, "idle");
    expect(session.state).toBe("paused");
    const resumed = session.play();
    await flush();
    expect(env.deps.WebSocket.instances).toHaveLength(2);
    expect(session.state).toBe("connecting");
    env.socket.handshake();
    await resumed;
    expect(session.state).toBe("playing");
    expect(states.some(([s]) => s === "failed")).toBe(false);
    capture(env, 2, 50000);
    env.socket.deliverBinary(raw());
    const [frame] = session.takeDue();
    expect(frame.timestamp).toBeCloseTo(9 * HOP_S, 9);
  });

  test("stop() closes the connection with 1000, releases the microphone and the graph once, and keeps the data", async () => {
    const { env, session } = await playingMic();
    capture(env, 4);
    env.socket.deliverBinary(raw());
    session.stop();
    session.stop();
    expect(env.socket.closedWith).toEqual({ code: 1000, reason: "client stop" });
    expect(env.deps.getUserMedia.stream.tracks.every((t) => t.stopped)).toBe(true);
    expect(env.context.state).toBe("closed");
    expect(env.worklet.disconnected).toBe(true);
    expect(session.state).toBe("stopped");
    expect(session.takeDue(100)).toEqual([]);
    expect(session.store.size()).toBe(1);
  });

  test("stop() while connecting closes the half-open connection and never builds the graph", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    const started = session.start();
    await flush();
    session.stop();
    await started;
    expect(env.socket.closedWith?.code).toBe(1000);
    expect(env.deps.AudioWorkletNode.instances).toHaveLength(0);
    expect(session.state).toBe("stopped");
  });
});

describe("the server's failures", () => {
  test("the server cannot be reached: unreachable, and the microphone is released", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    const started = session.start();
    await flush();
    env.socket.failToConnect();
    await started;
    expect(session.state).toBe("failed");
    expect(session.info.error.code).toBe("unreachable");
    expect(env.deps.getUserMedia.stream.tracks.every((t) => t.stopped)).toBe(true);
    expect(env.context.state).toBe("closed");
  });

  test("the server is full: busy; retry() starts again from the beginning", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    const started = session.start();
    await flush();
    env.socket.open();
    env.socket.serverClose(1013, "too many connections");
    await started;
    expect(session.info.error.code).toBe("busy");
    const again = session.retry();
    await flush();
    env.socket.handshake();
    await again;
    expect(session.state).toBe("playing");
    expect(env.deps.AudioContext.instances).toHaveLength(2);
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(2);
  });

  test("a page from another site is refused: refused", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    const started = session.start();
    await flush();
    env.socket.open();
    env.socket.serverClose(1008, "origin not allowed");
    await started;
    expect(session.info.error.code).toBe("refused");
  });

  test("the analysis stops while listening (1011): lost, the microphone pauses, and retry() continues the same timeline", async () => {
    const { env, session } = await playingMic();
    capture(env, 10); // 9 hops sent
    env.socket.serverClose(1011, "analysis stopped");
    expect(session.state).toBe("failed");
    expect(session.info.error.code).toBe("lost");
    expect(env.context.state).toBe("suspended");
    expect(env.deps.getUserMedia.stream.tracks.some((t) => t.stopped)).toBe(false); // kept for Try again
    const retried = session.retry();
    await flush();
    env.socket.handshake();
    await retried;
    expect(session.state).toBe("playing");
    expect(env.deps.WebSocket.instances).toHaveLength(2);
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(1);
    capture(env, 2, 50000);
    env.socket.deliverBinary(raw());
    const [frame] = session.takeDue();
    expect(frame.timestamp).toBeCloseTo(9 * HOP_S, 9);
  });

  test("a file: the connection drops, the music pauses, and retry() continues from the same point in the track", async () => {
    const { env, session } = await playingFile();
    env.elements[0].currentTime = 12.5;
    env.socket.serverClose(1011, "analysis stopped");
    expect(env.elements[0].paused).toBe(true);
    expect(session.info.error.code).toBe("lost");
    const retried = session.retry();
    await flush();
    env.socket.handshake();
    await retried;
    expect(session.state).toBe("playing");
    capture(env, 1, 99999);
    env.socket.deliverBinary(raw());
    const [frame] = session.takeDue(1e9);
    expect(frame.timestamp).toBeCloseTo(12.5, 9);
  });
});

describe("microphone failures, before any connection", () => {
  test.each([
    ["an insecure page", { secure: false }, "mic-insecure"],
    ["a refused permission", { mic: "NotAllowedError" }, "mic-denied"],
    ["no microphone", { mic: "NotFoundError" }, "mic-missing"],
    ["impossible constraints", { mic: "OverconstrainedError" }, "mic-missing"],
    ["a worklet that will not load", { failWorklet: true }, "unsupported"],
    ["no AudioWorkletNode", { noWorklet: true }, "unsupported"],
  ])("%s fails with %s, and no WebSocket is opened", async (_, options, code) => {
    const env = createAudioDeps(options);
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    await session.start();
    expect(session.state).toBe("failed");
    expect(session.info.error.code).toBe(code);
    expect(env.deps.WebSocket.instances).toHaveLength(0);
    if (code === "mic-insecure") expect(env.deps.getUserMedia).not.toHaveBeenCalled();
  });

  test("retry() after a refused microphone asks again", async () => {
    const env = createAudioDeps({ mic: "NotAllowedError" });
    const session = createAudioSession({ kind: "mic", deps: env.deps });
    await session.start();
    await session.retry();
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(2);
    expect(session.info.error.code).toBe("mic-denied");
  });
});

describe("the file path (kept in the session, not offered by the studio)", () => {
  test("the file goes to the capture worklet and, through a 0.25 s delay, to the speakers", async () => {
    const { env } = await playingFile();
    const ctx = env.context;
    const [src] = ctx.nodes("mediaElementSource");
    const [delay] = ctx.nodes("delay");
    expect(src.connections).toContain(env.worklet);
    expect(src.connections).toContain(delay);
    expect(delay.delayTime.value).toBe(0.25);
    expect(delay.connections[0].connections).toContain(ctx.destination);
  });

  test("frames are released at their centre time + D; frames arriving late raise D over 0.3 s", async () => {
    const { env, session } = await playingFile();
    capture(env, 1, 0);
    for (let i = 0; i < 3; i++) env.socket.deliverBinary(raw());
    expect(session.takeDue(0.2)).toEqual([]);
    expect(session.takeDue(0.25 + 0.0001).map((f) => f.timestamp)).toEqual([0]);

    const late = await playingFile();
    capture(late.env, 1, 0);
    late.env.context.currentTime = 5; // every frame arrives seconds after it was due
    for (let i = 0; i < 30; i++) late.env.socket.deliverBinary(raw());
    const [delay] = late.env.context.nodes("delay");
    expect(delay.delayTime.calls.find((c) => c[0] === "ramp")).toEqual(["ramp", 1, expect.closeTo(5.3, 9)]);
    expect(late.session.delay).toBe(1);
  });

  test("the end of the file stops the session (reason 'ended') after a short grace", async () => {
    const { env, session, states } = await playingFile();
    capture(env, 6);
    env.elements[0].dispatch("ended");
    await new Promise((r) => setTimeout(r, 40));
    expect(session.state).toBe("stopped");
    expect(states.at(-1)[1].reason).toBe("ended");
  });

  test("a file that ends before one window (1024 samples) was sent: too-short", async () => {
    const { env, session } = await playingFile();
    capture(env, 1); // about 470 samples
    env.elements[0].dispatch("ended");
    await new Promise((r) => setTimeout(r, 40));
    expect(session.info.error.code).toBe("too-short");
  });

  test("an <audio> error, or no canplay in time: undecodable, and nothing is sent", async () => {
    const env = createAudioDeps();
    const session = createAudioSession({ kind: "file", file: { name: "a.txt" }, deps: env.deps });
    const started = session.start();
    await flush();
    env.elements[0].dispatch("error");
    await started;
    expect(session.info.error.code).toBe("undecodable");
    expect(env.deps.WebSocket.instances).toHaveLength(0);
    expect(env.deps.revokeObjectURL).toHaveBeenCalled();

    const env2 = createAudioDeps();
    const slow = createAudioSession({ kind: "file", file: { name: "a.mp3" }, deps: env2.deps, timings: { canplayMs: 30 } });
    await slow.start();
    expect(slow.info.error.code).toBe("undecodable");
  });

  test("a browser that refuses play() without a fresh click leaves it paused, waiting for Play", async () => {
    const { session } = await playingFile({ deps: { playRejects: "NotAllowedError" } });
    expect(session.state).toBe("paused");
    expect(session.info.needsGesture).toBe(true);
  });
});

test("the microphone constraints turn the browser's voice processing off", () => {
  expect(MIC_CONSTRAINTS).toEqual({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
});
