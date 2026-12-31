// One audio source, from "start" to "stop" (specs/006-sync-audio-visual/contracts/audio-client.md § audioSession.js,
// data-model.md §2.3): the Web Audio graph, the /fft connection, the stream clock and the feature frames.
// Revised 2026-12-13 (research R31): the studio streams to the server again, and the server's fft.c (FFTW) does the
// analysis. The browser analysis of 2026-12-12 is gone.
//
//   file: <audio> → MediaElementSource ─┬─▶ capture worklet ─▶ (muted) destination
//                                       └─▶ DelayNode(D) ─▶ Gain ─▶ speakers      (heard D seconds later)
//   mic:  getUserMedia → MediaStreamSource ─▶ capture worklet ─▶ (muted) destination  (never played back)
//
// Captured batches are resampled to the server's rate and sent one hop at a time (2 KiB of float32 samples per
// message). Spectra come back, are turned into feature frames and queued; the visualization takes the ones that are
// due with takeDue(). Browser APIs come in through `deps`, so the whole flow runs in jsdom tests.
import { connectFft, fftUrl, FftError } from "./fftClient.js";
import { createResampler } from "./resampler.js";
import { createSyncClock } from "./syncClock.js";
import { createFeatureExtractor } from "./features.js";
import { createFeatureStore } from "./featureStore.js";

export const MIC_CONSTRAINTS = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } };
const MAX_QUEUE = 400; // about 4.6 s of frames: anything older is useless to the picture
const DEFAULT_TIMINGS = { canplayMs: 5000, endGraceMs: 500 };
/** File mode's starting sync delay: the network round trip plus the analysis (research R11). */
const INITIAL_FILE_DELAY = 0.25;

/** The real browser APIs, and the /fft address on this page's host. */
export function browserAudioDeps() {
  const g = globalThis;
  return {
    AudioContext: g.AudioContext ?? g.webkitAudioContext,
    AudioWorkletNode: g.AudioWorkletNode,
    WebSocket: g.WebSocket,
    getUserMedia: (c) => g.navigator.mediaDevices.getUserMedia(c),
    isSecureContext: () => Boolean(g.isSecureContext),
    createAudioElement: () => new g.Audio(),
    createObjectURL: (f) => g.URL.createObjectURL(f),
    revokeObjectURL: (u) => g.URL.revokeObjectURL(u),
    workletUrl: new URL("./capture.worklet.js", import.meta.url),
    fftUrl: fftUrl("pcm"),
    now: () => g.performance.now(),
  };
}

/** Can this browser capture audio from the page at all? */
export function audioSupported(deps) {
  return Boolean(deps?.AudioContext && deps?.AudioWorkletNode);
}

/**
 * @param {object} o
 * @param {"file"|"mic"} o.kind
 * @param {File} [o.file]
 * @param {AudioContext} [o.audioContext] one created earlier inside the visitor's click
 * @param {(state: string, info: object) => void} [o.onState]
 * @param {(drop: object) => void} [o.onDrop] the server's drop notices ({ type: "drop", where, bytes | frames })
 * @param {() => number} [o.voiceGate] the voice detector's gate (features.js)
 * @param {object} [o.deps]
 * @param {object} [o.timings]
 */
export function createAudioSession({ kind, file = null, audioContext = null, onState = () => {}, onDrop = () => {}, voiceGate, deps = browserAudioDeps(), timings = {} }) {
  const T = { ...DEFAULT_TIMINGS, ...timings };
  const label = kind === "mic" ? "Microphone" : file?.name ?? "Audio file";
  let state = "idle";
  let info = { label, kind };

  let ctx = audioContext;
  let worklet = null;
  let source = null;
  let delayNode = null;
  let gainNode = null;
  let muteNode = null;
  let audioEl = null;
  let objectUrl = null;
  let stream = null;
  let graphBuilt = false;

  let client = null;
  let config = null;
  let clock = null;
  let extract = null;
  let resampler = null;
  let chunk = null;
  let chunkFill = 0;
  let needAnchor = true;
  let idleClosed = false;
  let ended = false;
  let lostAt = null;
  let lastDelay = undefined;
  let framesReceived = 0;
  // Request/response counts for the readout: one chunk (one hop) sent gives one spectrum back.
  let chunksSent = 0;
  let chunksDroppedHere = 0; // not sent: the socket was backed up
  let chunksDroppedByServer = 0; // sent, but the server dropped them before the analysis (drop notices)
  let spectraSkippedByServer = 0; // analysed, but the server skipped sending them (drop notices)
  let store = null; // the session's stored feature dataset (created with the first connection)
  const queue = [];
  const timers = new Set();
  const listeners = [];

  const isStopped = () => state === "stopped";
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };

  function setState(s, extra = {}) {
    state = s;
    info = { ...info, ...extra };
    if (s !== "failed") delete info.error;
    onState(s, info);
  }

  /** Context time of the sound being heard now. */
  function nowContext() {
    if (!ctx) return 0;
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime > 0 && Number.isFinite(ts.performanceTime) && deps.now) {
      return ts.contextTime + Math.max(0, (deps.now() - ts.performanceTime) / 1000);
    }
    return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
  }

  // ---- the connection ----

  /** Opens /fft and waits for its config; `timeOffset` continues the timeline (seconds into the source). */
  async function connect(timeOffset) {
    client = connectFft({ url: deps.fftUrl, WebSocketImpl: deps.WebSocket });
    const c = client;
    c.onSpectrum = (s) => c === client && onSpectrum(s);
    c.onDrop = (d) => c === client && onDropMessage(d);
    c.onClose = (err) => c === client && onClientClose(err);
    config = await c.ready;
    idleClosed = false;
    clock = createSyncClock({
      mode: kind === "file" ? "file" : "mic",
      sampleRate: config.sampleRate,
      fftSize: config.fftSize,
      hopSize: config.hopSize,
      timeOffset,
      initialDelay: lastDelay ?? INITIAL_FILE_DELAY,
      onDelayChange,
    });
    lastDelay = clock.delay;
    store ??= createFeatureStore({ sampleRate: config.sampleRate, fftSize: config.fftSize, hopSize: config.hopSize, source: { kind, label } });
    extract = createFeatureExtractor({ ...config, voiceGate });
    resampler = createResampler({ fromRate: ctx.sampleRate, toRate: config.sampleRate });
    chunk = new Float32Array(config.hopSize);
    chunkFill = 0;
    needAnchor = true;
  }

  function onDelayChange(d) {
    lastDelay = d;
    if (!delayNode || !ctx) return;
    const t = ctx.currentTime;
    const p = delayNode.delayTime;
    p.cancelScheduledValues?.(t);
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(d, t + 0.3);
  }

  function onSpectrum(spectrum) {
    if (!clock || isStopped()) return;
    // Due times use the time being heard; the latency uses the capture clock (currentTime), which is ahead of it.
    const meta = clock.nextFrame(nowContext(), ctx?.currentTime ?? nowContext());
    const frame = extract(spectrum, meta.timestamp);
    queue.push({ meta, frame });
    store.append(frame);
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
    framesReceived++;
    session.onFrame?.(frame);
  }

  function onDropMessage(msg) {
    if (!clock) return;
    if (msg.where === "input") {
      clock.noteDropped({ samples: Math.floor((msg.bytes ?? 0) / 4), where: "server" });
      chunksDroppedByServer += Math.round((msg.bytes ?? 0) / 4 / (config?.hopSize ?? 512));
    } else if (msg.where === "output") {
      clock.noteDropped({ frames: msg.frames ?? 0 });
      spectraSkippedByServer += msg.frames ?? 0;
    }
    onDrop(msg);
  }

  function onClientClose(err) {
    if (!err || isStopped() || state === "failed") return;
    client = null;
    if (err.code === "idle") {
      idleClosed = true; // reconnect quietly on play()
      return;
    }
    if (state === "preparing" || state === "connecting") return; // the start sequence reports it
    if (kind === "file" && audioEl) {
      lostAt = audioEl.currentTime;
      audioEl.pause();
    } else {
      ctx?.suspend?.()?.catch?.(() => {});
    }
    fail(err.code === "busy" || err.code === "refused" ? err.code : "lost");
  }

  // ---- capture ----

  function onBatch({ samples, startFrame }) {
    if (state !== "playing" || ended || !client || !clock) return;
    if (needAnchor) {
      // After a start, a pause or a reconnect: the next hop of the stream begins with this batch.
      resampler.reset();
      chunkFill = 0;
      clock.anchor(startFrame / ctx.sampleRate);
      needAnchor = false;
    }
    const out = resampler.push(samples);
    const hop = chunk.length;
    for (let i = 0; i < out.length; i++) {
      chunk[chunkFill++] = out[i];
      if (chunkFill === hop) {
        const ok = client.send(chunk);
        clock.noteSent(hop);
        if (ok) chunksSent++;
        else {
          chunksDroppedHere++;
          clock.noteDropped({ samples: hop });
        }
        chunk = new Float32Array(hop); // the socket may still hold the last one
        chunkFill = 0;
      }
    }
  }

  function buildGraph() {
    worklet = new deps.AudioWorkletNode(ctx, "sva-capture", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    worklet.port.onmessage = (ev) => onBatch(ev.data);
    muteNode = ctx.createGain();
    muteNode.gain.value = 0;
    worklet.connect(muteNode);
    muteNode.connect(ctx.destination);
    if (kind === "file") {
      source = ctx.createMediaElementSource(audioEl);
      source.connect(worklet);
      delayNode = ctx.createDelay(1.0);
      delayNode.delayTime.value = clock.delay;
      gainNode = ctx.createGain();
      source.connect(delayNode);
      delayNode.connect(gainNode);
      gainNode.connect(ctx.destination);
    } else {
      source = ctx.createMediaStreamSource(stream);
      source.connect(worklet);
    }
    graphBuilt = true;
  }

  function on(el, type, fn) {
    el.addEventListener(type, fn);
    listeners.push([el, type, fn]);
  }

  function loadFile() {
    audioEl = deps.createAudioElement();
    objectUrl = deps.createObjectURL(file);
    audioEl.preload = "auto";
    audioEl.src = objectUrl;
    return new Promise((resolve, reject) => {
      const timer = later(() => reject(new FftError("undecodable")), T.canplayMs);
      on(audioEl, "canplay", () => {
        clearTimeout(timer);
        timers.delete(timer);
        resolve();
      });
      on(audioEl, "error", () => {
        clearTimeout(timer);
        timers.delete(timer);
        reject(new FftError("undecodable"));
      });
    });
  }

  function onEnded() {
    if (isStopped() || ended) return;
    ended = true;
    const sent = clock?.clientSamples ?? 0;
    later(() => {
      if (isStopped()) return;
      if (sent < (config?.fftSize ?? 1024)) fail("too-short");
      else stop({ reason: "ended" });
    }, T.endGraceMs);
  }

  async function resumeSource() {
    needAnchor = true;
    if (kind === "file") {
      try {
        await audioEl.play();
      } catch (err) {
        if (err?.name === "NotAllowedError") {
          // The browser wants a fresh click: the studio's Play button (setPlaying(true)) gives one.
          setState("paused", { needsGesture: true });
          return;
        }
        throw new FftError("undecodable");
      }
    } else {
      await ctx.resume?.();
    }
    if (!isStopped()) setState("playing", { needsGesture: false });
  }

  // ---- teardown ----

  /** Releases everything; `keepGraph` keeps the microphone or file and the graph for "Try again" after a lost connection. */
  function teardown({ keepGraph = false } = {}) {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    const c = client;
    client = null;
    c?.close();
    queue.length = 0;
    if (keepGraph) return;
    for (const [el, type, fn] of listeners.splice(0)) el.removeEventListener(type, fn);
    if (worklet) worklet.port.onmessage = null;
    for (const n of [source, worklet, delayNode, gainNode, muteNode]) {
      try {
        n?.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    worklet = source = delayNode = gainNode = muteNode = null;
    graphBuilt = false;
    if (audioEl) {
      audioEl.pause();
      audioEl.removeAttribute("src");
      audioEl.load?.();
      audioEl = null;
    }
    if (objectUrl) {
      deps.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    if (stream) {
      for (const t of stream.getTracks()) t.stop();
      stream = null;
    }
    if (ctx && ctx.state !== "closed") ctx.close?.()?.catch?.(() => {});
    ctx = null;
  }

  function fail(code) {
    if (isStopped()) return;
    teardown({ keepGraph: code === "lost" && graphBuilt });
    setState("failed", { error: { code } });
  }

  // ---- public ----

  async function start() {
    if (state !== "idle") return;
    ended = false;
    setState("preparing");
    try {
      if (!audioSupported(deps)) return fail("unsupported");
      if (kind === "mic" && !deps.isSecureContext()) return fail("mic-insecure");
      if (!ctx) {
        try {
          ctx = new deps.AudioContext({ latencyHint: "interactive" }); // synchronous: still inside the click
        } catch {
          return fail("unsupported"); // e.g. the browser's limit on audio contexts
        }
      }
      ctx.resume?.()?.catch?.(() => {});
      try {
        await ctx.audioWorklet.addModule(deps.workletUrl);
      } catch {
        return fail("unsupported");
      }
      if (isStopped()) return;
      if (kind === "mic") {
        try {
          stream = await deps.getUserMedia(MIC_CONSTRAINTS);
        } catch (err) {
          return fail(err?.name === "NotAllowedError" || err?.name === "SecurityError" ? "mic-denied" : "mic-missing");
        }
      } else {
        await loadFile();
        on(audioEl, "ended", onEnded);
      }
      if (isStopped()) return;
      setState("connecting");
      await connect(0);
      if (isStopped()) return;
      buildGraph();
      await resumeSource();
    } catch (err) {
      if (!isStopped()) fail(err instanceof FftError ? err.code : "unreachable");
    }
  }

  function pause() {
    if (state !== "playing") return;
    if (kind === "file") audioEl.pause();
    else ctx?.suspend?.()?.catch?.(() => {});
    needAnchor = true;
    setState("paused");
  }

  async function play() {
    if (state !== "paused") return;
    try {
      if (!client || idleClosed) {
        setState("connecting");
        await connect(kind === "file" ? audioEl.currentTime : clock?.position ?? 0);
        if (isStopped()) return;
      }
      await resumeSource();
    } catch (err) {
      if (!isStopped()) fail(err instanceof FftError ? err.code : "unreachable");
    }
  }

  async function retry() {
    if (state !== "failed") return;
    const code = info.error?.code;
    if (code === "lost" && graphBuilt) {
      // The microphone (or file) and the graph are still there: reconnect and continue the same timeline.
      setState("connecting");
      try {
        await connect(kind === "file" ? lostAt ?? audioEl?.currentTime ?? 0 : clock?.position ?? 0);
        if (isStopped()) return;
        await resumeSource();
      } catch (err) {
        if (!isStopped()) fail(err instanceof FftError ? err.code : "unreachable");
      }
      return;
    }
    teardown();
    state = "idle";
    await start();
  }

  function stop({ reason } = {}) {
    if (isStopped()) return;
    teardown();
    setState("stopped", { reason });
  }

  /** The feature frames due now, in order (empty while there is nothing to show). */
  function takeDue(now) {
    if (!clock || isStopped()) return [];
    return clock.takeDue(now ?? nowContext(), queue).map((it) => it.frame);
  }

  const session = {
    kind,
    label,
    start,
    stop,
    pause,
    play,
    retry,
    takeDue,
    onFrame: null,
    get state() {
      return state;
    },
    get info() {
      return info;
    },
    get delay() {
      return clock?.delay ?? lastDelay ?? INITIAL_FILE_DELAY;
    },
    get latencyMs() {
      return clock ? clock.latencyMs : 0;
    },
    get framesPerSecond() {
      return clock ? clock.framesPerSecond : 0;
    },
    get framesReceived() {
      return framesReceived;
    },
    /**
     * Requests and responses on /fft for this session: `sent` chunks (one hop, 11.6 ms each), `received`
     * spectra, `dropped` (here or by the server), and `waiting`: sent but not answered yet. Each chunk gives one
     * spectrum, so `waiting` × 11.6 ms is roughly how far behind the answers are (the round trip).
     */
    get requests() {
      const droppedByServer = chunksDroppedByServer + spectraSkippedByServer;
      return {
        sent: chunksSent,
        received: framesReceived,
        waiting: Math.max(0, chunksSent - droppedByServer - framesReceived),
        dropped: chunksDroppedHere + droppedByServer,
      };
    },
    /** Every feature frame of this session (kept after stop, for "Download data"). */
    get store() {
      return store;
    },
  };
  return session;
}
