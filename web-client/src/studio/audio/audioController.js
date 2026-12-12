// What both Sync Audio Visual visualizations do with sound (specs/006-sync-audio-visual/contracts/audio-client.md
// § audioController.js, research R29): the actions (Microphone, Stop, Download data), one audio session at a time,
// the messages and notices, the frames each animation frame, and the two readout panels. Taken out of the
// fluid's instance on 2026-12-12 so the dunes share it; the behaviour is the fluid's.
//
// The visualization calls, once per animation frame: pump() and takeFrames() in its first step() (later steps in
// the same frame get nothing), pump() again in render() for frames with no step (it does nothing if a step already
// pumped), then endFrame() at the end of render(). Browser APIs and the session factory are injected, so this runs
// in jsdom tests with fakes.
import { createAudioSession, browserAudioDeps, audioSupported } from "./audioSession.js";
import { messageFor } from "./messages.js";
import { demoFrame } from "./demo.js";
import { engineLabel } from "./analysis/analyser.js";
import { downloadBlob, fileStamp, slugify } from "../core/exportFile.js";

export const NO_SOURCE = "off — press Microphone and speak";
export const SOURCE_TITLE = "Microphone";
export const ANALYSIS_TITLE = "Analysis";
export const NOT_STARTED = "not started";
export const SKIPPED_NOTE = "Some audio was skipped to keep up; the picture stays in sync.";
export const NO_DATA_NOTE = "No data yet: use the microphone first.";
export const GESTURE_TEXT = "The browser is waiting for a click to start listening.";
const DROP_NOTICE_MS = 10000;
const ACTIVE = new Set(["preparing", "playing", "paused"]);
/** Always two decimals ("1.00", not "1"), so the panel keeps its width as the levels change. */
const level = (x) => (Math.round(x * 100) / 100).toFixed(2);

/** "cpu" when the page address asks for the CPU engine (`?fft=cpu`, FR-037), "auto" otherwise. */
export function forcedEngine(search) {
  try {
    return new URLSearchParams(search ?? "").get("fft") === "cpu" ? "cpu" : "auto";
  } catch {
    return "auto";
  }
}

/**
 * @param {object} o
 * @param {object} o.ctx the module context
 * @param {object} [o.deps] the browser audio APIs (audioSession.browserAudioDeps), passed on to each session
 * @param {(options: object) => object} [o.createSession] audioSession.createAudioSession, or a fake
 * @param {object|null} [o.analysisGpu] the visualization's GPU toolkit handle: the GLSL engine runs on its context
 * @param {() => string} [o.readAddress] the page address's query string (for ?fft=cpu)
 * @param {() => number} [o.now] milliseconds, for spacing the notices
 * @param {() => void} [o.onSourceChange] a session started or ended: the visualization resets its level following
 */
export function createAudioController({
  ctx,
  deps = browserAudioDeps(),
  createSession = createAudioSession,
  analysisGpu = null,
  readAddress = () => globalThis.location?.search ?? "",
  now = () => Date.now(),
  onSourceChange = () => {},
}) {
  const supported = audioSupported(deps);
  const sourceListeners = new Set([onSourceChange]);
  const sourceChanged = () => sourceListeners.forEach((fn) => fn());
  let session = null;
  let lastStore = null; // the last session's data, for Download data after Stop
  let lastAnalysis = null; // its engine and counts, kept on screen after Stop (null: none yet)
  let lastLatency = null;
  let lastLevels = null;
  let demoStep = 0;
  let pumped = false;
  let taken = false;
  let lastDropNotice = -Infinity;
  let destroyed = false;

  const active = () => Boolean(session && ACTIVE.has(session.state));

  /** Remembers what the panels and Download data still need from a session that is ending. */
  function keepLast(s) {
    lastStore = s.store ?? lastStore;
    lastAnalysis = s.analysis ?? lastAnalysis;
    if (lastAnalysis?.analysed > 0) lastLatency = Math.round(s.latencyMs);
  }

  /**
   * The two panels: Microphone below the playback controls (what is listening, how late, the levels) and Analysis
   * below the status line (which engine, and how many spectra each made). `levels` are the visualization's own
   * smoothed levels; the last ones given are reused when a state change reports.
   */
  function report({ levels } = {}) {
    if (destroyed) return;
    if (levels) lastLevels = levels;
    if (session) {
      lastAnalysis = session.analysis ?? lastAnalysis;
      if (lastAnalysis?.analysed > 0) lastLatency = Math.round(session.latencyMs);
    }
    const streaming = session?.state === "playing";
    const lv = streaming ? lastLevels : null;
    const suffix = session && session.state !== "playing" ? ` (${session.state})` : "";
    ctx.reportDetails?.({
      slot: "controls",
      title: SOURCE_TITLE,
      stats: {
        source: active() ? `${session.label}${suffix}` : NO_SOURCE,
        latencyMs: lastLatency,
        bass: lv ? level(lv.bass) : null,
        mid: lv ? level(lv.mid) : null,
        treble: lv ? level(lv.treble) : null,
        framesPerSecond: streaming ? Math.round(session.framesPerSecond) : null,
      },
    });
    const a = lastAnalysis;
    ctx.reportDetails?.({
      title: ANALYSIS_TITLE,
      stats: a
        ? { engine: engineLabel(a.engine, a.reason), analysed: a.analysed, onGpu: a.onGpu, onCpu: a.onCpu, inFlight: a.inFlight, dropped: a.dropped }
        : { engine: NOT_STARTED, analysed: null, onGpu: null, onCpu: null, inFlight: null, dropped: null },
    });
  }

  function onState(s, info) {
    if (destroyed) return;
    if (s === "playing") ctx.clearMessage();
    else if (s === "failed") {
      const m = messageFor(info?.error?.code);
      ctx.showMessage(m.retry ? { text: m.text, actionLabel: "Try again", onAction: retry } : { text: m.text });
    } else if (s === "paused" && info?.needsGesture) {
      ctx.showMessage({
        text: GESTURE_TEXT,
        actionLabel: "Play",
        onAction: () => {
          ctx.clearMessage();
          ctx.requestPlay();
          session?.play();
        },
      });
    } else if (s === "stopped") {
      // The session ended on its own (a file's end): keep its data, and let the visualization settle.
      keepLast(session);
      demoStep = 0;
      sourceChanged();
    }
    report();
  }

  function onDrop() {
    const t = now();
    if (t - lastDropNotice < DROP_NOTICE_MS) return;
    lastDropNotice = t;
    ctx.reportNotice(SKIPPED_NOTE);
  }

  function retry() {
    ctx.clearMessage();
    ctx.requestPlay();
    session?.retry();
  }

  /** Stops the current session quietly (the caller reports). */
  function endSession() {
    if (!session) return;
    const s = session;
    keepLast(s);
    session = null;
    s.stop();
  }

  function startSession(kind) {
    endSession();
    lastAnalysis = null; // a new session starts its own counts
    lastLatency = null;
    lastLevels = { bass: 0, mid: 0, treble: 0, power: 0 }; // the visualization restarts its levels too (onSourceChange)
    demoStep = 0;
    sourceChanged();
    ctx.clearMessage();
    let created = null;
    // Callbacks from a session that is no longer the current one (replaced or stopped) are ignored.
    const mine = (fn) => (...args) => {
      if (created && session === created) fn(...args);
    };
    created = createSession({
      kind,
      deps,
      analysisGpu,
      force: forcedEngine(readAddress()),
      onState: mine(onState),
      onDrop: mine(onDrop),
    });
    session = created;
    ctx.requestPlay(); // a source started on purpose: the studio plays, even under reduced motion
    session.start();
    report();
  }

  function stopSession() {
    if (!session) return;
    endSession();
    demoStep = 0;
    sourceChanged();
    report();
  }

  function unsupportedMessage() {
    ctx.showMessage({ text: messageFor("unsupported").text });
  }

  function download() {
    const store = session?.store ?? lastStore;
    if (!store || !store.size()) {
      ctx.reportNotice(NO_DATA_NOTE);
      return;
    }
    const name = `sync-audio-visual-${slugify(store.meta.source?.label || "audio")}-${fileStamp()}.json`;
    downloadBlob(new Blob([JSON.stringify(store.toJSON())], { type: "application/json" }), name);
  }

  function action(id) {
    if (destroyed) return;
    switch (id) {
      case "mic":
        if (!supported) return unsupportedMessage();
        startSession("mic");
        break;
      case "stop":
        stopSession();
        ctx.clearMessage();
        break;
      case "download":
        download();
        break;
      default:
        break; // the studio offers no other source
    }
  }

  if (!supported) unsupportedMessage();
  report();

  return {
    action,
    report,
    /**
     * The analysis's work for this animation frame (the GLSL engine reads back what it finished and dispatches what
     * waits). At most once per frame: later calls do nothing until endFrame(). It also runs while paused, so results
     * already on the graphics card are delivered rather than taken over by the CPU at the next Play.
     */
    pump() {
      if (pumped) return;
      pumped = true;
      if (active()) session.pump?.();
    },
    /**
     * The feature frames for this step: the session's frames due now (once per animation frame; a second step in
     * the same frame gets none), or one demonstration frame per call when the hidden `demo` value is on and no source
     * is active (the catalog picture), or none.
     */
    takeFrames(values = {}, seed = 0) {
      if (active()) {
        const due = taken || session.state !== "playing" ? [] : session.takeDue();
        taken = true;
        return { frames: due, demo: false };
      }
      if (values.demo) return { frames: [demoFrame(demoStep++, seed)], demo: true };
      return { frames: [], demo: false };
    },
    /** Ends the animation frame: pump() and takeFrames() act again in the next one. */
    endFrame() {
      pumped = false;
      taken = false;
    },
    /** The visitor's Play and Pause (not the hidden-tab pause): listening follows them. */
    setPlaying(playing) {
      if (!active()) return;
      if (playing) session.play();
      else session.pause();
    },
    /** The visualization's Reset: the demonstration starts over. The session is untouched. */
    reset() {
      demoStep = 0;
    },
    /**
     * Calls `fn` whenever a session starts or ends, so the visualization can reset its level following (the
     * controller is made before the instance that listens). Returns a function that removes the listener.
     */
    onSourceChange(fn) {
      sourceListeners.add(fn);
      return () => sourceListeners.delete(fn);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      const s = session;
      session = null;
      s?.stop();
      sourceListeners.clear();
    },
    get active() {
      return active();
    },
    get supported() {
      return supported;
    },
    /** The current session (debugging and GPU tests). */
    get session() {
      return session;
    },
  };
}
