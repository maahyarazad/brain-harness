// One audio source, from "start" to "stop" (specs/006-sync-audio-visual/contracts/audio-client.md § audioSession.js,
// data-model.md §2.3): the Web Audio graph, the browser analysis, the stream clock and the feature frames.
// Revised 2026-12-12: the analysis runs in the browser and nothing goes to the server (research R19, R22).
//
//   file: <audio> → MediaElementSource ─┬─▶ capture worklet ─▶ (muted) destination
//                                       └─▶ DelayNode(D) ─▶ Gain ─▶ speakers      (heard D seconds later)
//   mic:  getUserMedia → MediaStreamSource ─▶ capture worklet ─▶ (muted) destination  (never played back)
//
// Captured batches are resampled to 44.1 kHz and cut into fft.c's windows (framer.js). The analyser analyses each
// window on the visualization's GL context (the GLSL engine) when it can, on the CPU otherwise, and hands the
// spectra back in window order. They are turned into feature frames and queued; the visualization takes the ones
// that are due with takeDue(). Browser APIs come in through `deps`, so the whole flow runs in jsdom tests.
import { ANALYSIS } from "./analysis/config.js";
import { createFramer } from "./analysis/framer.js";
import { createCpuFft } from "./analysis/fftCpu.js";
import { createGpuFft } from "./analysis/fftGpu.js";
import { createAnalyser } from "./analysis/analyser.js";
import { createResampler } from "./resampler.js";
import { createSyncClock } from "./syncClock.js";
import { createFeatureExtractor } from "./features.js";
import { createFeatureStore } from "./featureStore.js";

export const MIC_CONSTRAINTS = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } };
const MAX_QUEUE = 400; // about 4.6 s of frames: anything older is useless to the picture
const DEFAULT_TIMINGS = { canplayMs: 5000, endGraceMs: 500 };
/** File mode's starting sync delay: the local pipeline's latency, with no network (research R11 revision). */
const INITIAL_FILE_DELAY = 0.12;

/** A failure with one of the codes in messages.js. */
class SessionError extends Error {
  constructor(code) {
    super(code);
    this.name = "SessionError";
    this.code = code;
  }
}

/** The real browser APIs. `createGpuFft` is the GLSL engine's factory (analysis/fftGpu.js). */
export function browserAudioDeps() {
  const g = globalThis;
  return {
    AudioContext: g.AudioContext ?? g.webkitAudioContext,
    AudioWorkletNode: g.AudioWorkletNode,
    getUserMedia: (c) => g.navigator.mediaDevices.getUserMedia(c),
    isSecureContext: () => Boolean(g.isSecureContext),
    createAudioElement: () => new g.Audio(),
    createObjectURL: (f) => g.URL.createObjectURL(f),
    revokeObjectURL: (u) => g.URL.revokeObjectURL(u),
    workletUrl: new URL("./capture.worklet.js", import.meta.url),
    now: () => g.performance.now(),
    createGpuFft,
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
 * @param {object} [o.analysisGpu] the visualization's GPU toolkit handle: the GLSL engine runs on its context
 * @param {"auto"|"cpu"} [o.force] "cpu" forces the CPU engine (?fft=cpu)
 * @param {(state: string, info: object) => void} [o.onState]
 * @param {(drop: { frames: number }) => void} [o.onDrop] frames the analysis had to drop (more than 2 s behind)
 * @param {object} [o.deps]
 * @param {object} [o.timings]
 */
export function createAudioSession({
  kind,
  file = null,
  audioContext = null,
  analysisGpu = null,
  force = "auto",
  onState = () => {},
  onDrop = () => {},
  deps = browserAudioDeps(),
  timings = {},
}) {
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

  let clock = null;
  let extract = null;
  let resampler = null;
  let framer = null;
  let analyser = null;
  let lastAnalysis = null; // kept after stop, for the readout
  let needAnchor = true;
  let ended = false;
  let lastDelay = undefined;
  let framesReceived = 0;
  let store = null; // the session's stored feature dataset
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

  // ---- the analysis ----

  function createAnalysis() {
    clock = createSyncClock({
      mode: kind === "file" ? "file" : "mic",
      sampleRate: ANALYSIS.sampleRate,
      fftSize: ANALYSIS.fftSize,
      hopSize: ANALYSIS.hopSize,
      initialDelay: lastDelay ?? INITIAL_FILE_DELAY,
      onDelayChange,
    });
    lastDelay = clock.delay;
    store ??= createFeatureStore({ sampleRate: ANALYSIS.sampleRate, fftSize: ANALYSIS.fftSize, hopSize: ANALYSIS.hopSize, source: { kind, label } });
    extract = createFeatureExtractor(ANALYSIS);
    resampler = createResampler({ fromRate: ctx.sampleRate, toRate: ANALYSIS.sampleRate });
    framer = createFramer(ANALYSIS);
    let gpu = null;
    if (deps.createGpuFft && analysisGpu) {
      try {
        gpu = deps.createGpuFft(analysisGpu, { fftSize: ANALYSIS.fftSize });
      } catch {
        gpu = null; // the CPU engine always works
      }
    }
    analyser = createAnalyser({
      config: ANALYSIS,
      cpu: createCpuFft(ANALYSIS),
      gpu,
      force,
      now: deps.now ?? (() => 0),
      onSpectrum,
      onDrop: onAnalyserDrop,
    });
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

  function onSpectrum(magnitudes, index, engine) {
    if (!clock || isStopped()) return;
    // Due times use the time being heard; the latency uses the capture clock (currentTime), which is ahead of it.
    const meta = clock.nextFrame(nowContext(), ctx?.currentTime ?? nowContext());
    const frame = extract(magnitudes, meta.timestamp);
    queue.push({ meta, frame });
    store.append(frame, engine);
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
    framesReceived++;
    session.onFrame?.(frame);
  }

  function onAnalyserDrop(drop) {
    clock?.noteDropped({ frames: drop.frames });
    onDrop(drop);
  }

  function analysisSnapshot() {
    return analyser ? { engine: analyser.engine, reason: analyser.reason, ...analyser.stats } : lastAnalysis;
  }

  // ---- capture ----

  function onBatch({ samples, startFrame }) {
    if (state !== "playing" || ended || !analyser || !clock) return;
    if (needAnchor) {
      // After a start or a pause: the next hop of the stream begins with this batch.
      resampler.reset();
      framer.dropPartial();
      clock.anchor(startFrame / ctx.sampleRate);
      needAnchor = false;
    }
    for (const window of framer.push(resampler.push(samples))) {
      clock.noteSent(ANALYSIS.hopSize);
      analyser.push(window);
      if (!analyser) return; // stopped from a callback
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
      const timer = later(() => reject(new SessionError("undecodable")), T.canplayMs);
      on(audioEl, "canplay", () => {
        clearTimeout(timer);
        timers.delete(timer);
        resolve();
      });
      on(audioEl, "error", () => {
        clearTimeout(timer);
        timers.delete(timer);
        reject(new SessionError("undecodable"));
      });
    });
  }

  function onEnded() {
    if (isStopped() || ended) return;
    ended = true;
    const sent = clock?.clientSamples ?? 0;
    later(() => {
      if (isStopped()) return;
      if (sent < ANALYSIS.fftSize) fail("too-short");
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
        throw new SessionError("undecodable");
      }
    } else {
      await ctx.resume?.();
    }
    if (!isStopped()) setState("playing", { needsGesture: false });
  }

  // ---- teardown ----

  function teardown() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    queue.length = 0;
    if (analyser) {
      lastAnalysis = analysisSnapshot();
      analyser.destroy(); // releases the GLSL engine's textures, read-back buffers and fences
      analyser = null;
    }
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
    if (ctx && ctx.state !== "closed") ctx.close?.().catch?.(() => {});
    ctx = null;
  }

  function fail(code) {
    if (isStopped()) return;
    teardown();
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
      createAnalysis();
      buildGraph();
      await resumeSource();
    } catch (err) {
      if (!isStopped()) fail(err instanceof SessionError ? err.code : "unsupported");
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
      await resumeSource();
    } catch (err) {
      if (!isStopped()) fail(err instanceof SessionError ? err.code : "unsupported");
    }
  }

  async function retry() {
    if (state !== "failed") return;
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

  /** Once per animation frame: the GLSL engine reads back what it finished and dispatches what waits. */
  function pump() {
    analyser?.pump();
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
    pump,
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
    /** { engine, reason, analysed, onGpu, onCpu, inFlight, dropped, takeovers }, kept after stop; null before start. */
    get analysis() {
      return analysisSnapshot();
    },
    /** Every feature frame of this session (kept after stop, for "Download data"). */
    get store() {
      return store;
    },
  };
  return session;
}
