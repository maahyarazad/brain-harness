// What both Sync Audio Visual visualizations do with sound (specs/006-sync-audio-visual/contracts/audio-client.md
// § audioController.js, research R29): the actions (Microphone, Stop, Download data), one audio session at a time,
// the messages and notices, the frames each animation frame, and the two readout panels. Taken out of the
// fluid's instance on 2026-12-12 so the dunes share it; the behaviour is the fluid's. Revised 2026-12-13 (research
// R31): the sessions stream to the server's /fft again, so the second panel shows that connection's requests and
// responses, and there is no analysis to pump.
//
// The visualization calls, once per animation frame: takeFrames() in its first step() (later steps in the same frame
// get nothing), then endFrame() at the end of render(). Browser APIs and the session factory are injected, so this
// runs in jsdom tests with fakes.
import { createAudioSession, browserAudioDeps, audioSupported } from "./audioSession.js";
import { messageFor } from "./messages.js";
import { SOUND_GATE_DB } from "./features.js";
import { demoFrame } from "./demo.js";
import { downloadBlob, fileStamp, slugify } from "../core/exportFile.js";
import { CONNECTION_NOTE, CONNECTION_TITLE, GESTURE_TEXT } from "../core/wording.js";

export { CONNECTION_NOTE, CONNECTION_TITLE, GESTURE_TEXT };
export const NO_SOURCE = "off — press Microphone and play or say something";
export const SOURCE_TITLE = "Microphone";
/** One line under each panel's title: what its numbers are. */
export const SOURCE_NOTE = "What is listening, how late the picture runs, and the sound's levels from 0 to 1.";
export const NOT_CONNECTED = "not connected";
export const SKIPPED_NOTE = "Some audio was skipped to keep up; the picture stays in sync.";
export const NO_DATA_NOTE = "No data yet: use the microphone first.";
const DROP_NOTICE_MS = 10000;
const ACTIVE = new Set(["preparing", "connecting", "playing", "paused"]);
/** The connection, as the WebSocket panel names it, for each session state. */
const CONNECTION = { preparing: "connecting", connecting: "connecting", playing: "open", paused: "open (paused)", failed: "failed", stopped: "closed" };
const HOP_MS = (256 / 22050) * 1000; // one chunk of audio: 11.6 ms
/** Always two decimals ("1.00", not "1"), so the panel keeps its width as the levels change. */
const level = (x) => (Math.round(x * 100) / 100).toFixed(2);

/**
 * @param {object} o
 * @param {object} o.ctx the module context
 * @param {object} [o.deps] the browser audio APIs and the /fft address (audioSession.browserAudioDeps), passed on to each session
 * @param {(options: object) => object} [o.createSession] audioSession.createAudioSession, or a fake
 * @param {() => number} [o.now] milliseconds, for spacing the notices
 * @param {() => void} [o.onSourceChange] a session started or ended: the visualization resets its level following
 */
export function createAudioController({ ctx, deps = browserAudioDeps(), createSession = createAudioSession, now = () => Date.now(), onSourceChange = () => {} }) {
  const supported = audioSupported(deps);
  const sourceListeners = new Set([onSourceChange]);
  const sourceChanged = () => sourceListeners.forEach((fn) => fn());
  let session = null;
  let lastStore = null; // the last session's data, for Download data after Stop
  let lastRequests = null; // its counts, kept on screen after Stop (null: none yet, shown as dashes)
  let lastConnection = NOT_CONNECTED;
  let lastLatency = null;
  let lastLevels = null;
  let demoStep = 0;
  let taken = false;
  let lastDropNotice = -Infinity;
  let soundGate = SOUND_GATE_DB;
  let destroyed = false;

  const active = () => Boolean(session && ACTIVE.has(session.state));

  /** Remembers what the panels and Download data still need from a session that is ending. */
  function keepLast(s) {
    lastStore = s.store ?? lastStore;
    lastRequests = s.requests ?? lastRequests;
    lastConnection = CONNECTION.stopped;
    if (lastRequests?.received > 0) lastLatency = Math.round(s.latencyMs);
  }

  /**
   * The two panels: Microphone below the playback controls (what is listening, how late, the levels) and the
   * WebSocket panel below the status line (how many audio chunks went to /fft and how many spectra came back, one
   * per chunk; each waiting chunk is 11.6 ms of audio, so "waiting ≈ ms" is roughly the round trip). `levels` are
   * the visualization's own smoothed levels; the last ones given are reused when a state change reports.
   */
  function report({ levels } = {}) {
    if (destroyed) return;
    if (levels) lastLevels = levels;
    if (session) {
      lastConnection = CONNECTION[session.state] ?? session.state;
      lastRequests = session.requests ?? lastRequests;
      // The latency is only known once a response has arrived.
      if (lastRequests?.received > 0) lastLatency = Math.round(session.latencyMs);
    }
    const streaming = session?.state === "playing";
    const lv = streaming ? lastLevels : null;
    const suffix = session && session.state !== "playing" ? ` (${session.state})` : "";
    ctx.reportDetails?.({
      slot: "controls",
      title: SOURCE_TITLE,
      note: SOURCE_NOTE,
      stats: {
        source: active() ? `${session.label}${suffix}` : NO_SOURCE,
        latencyMs: lastLatency,
        bass: lv ? level(lv.bass) : null,
        mid: lv ? level(lv.mid) : null,
        treble: lv ? level(lv.treble) : null,
        framesPerSecond: streaming ? Math.round(session.framesPerSecond) : null,
      },
    });
    const r = lastRequests;
    ctx.reportDetails?.({
      title: CONNECTION_TITLE,
      note: CONNECTION_NOTE,
      stats: {
        connection: lastConnection,
        requestsSent: r ? r.sent : null,
        responsesReceived: r ? r.received : null,
        waiting: r ? r.waiting : null,
        waitingMs: r ? Math.round(r.waiting * HOP_MS) : null,
        dropped: r ? r.dropped : null,
      },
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

  /** The server dropped audio or skipped spectra to keep up: a short note, at most once every 10 s. */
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
    lastRequests = null; // a new session starts its own counts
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
    created = createSession({ kind, deps, onState: mine(onState), onDrop: mine(onDrop), soundGate: () => soundGate });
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

  async function download() {
    const store = session?.store ?? lastStore;
    if (!store || !store.size()) {
      ctx.reportNotice(NO_DATA_NOTE);
      return;
    }
    const name = `sync-audio-visual-${slugify(store.meta.source?.label || "audio")}-${fileStamp()}.json`;
    const saved = await downloadBlob(new Blob([JSON.stringify(store.toJSON())], { type: "application/json" }), name);
    if (saved?.message && !destroyed) ctx.reportNotice(saved.message);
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
    /** Ends the animation frame: takeFrames() gives frames again in the next one. */
    endFrame() {
      taken = false;
    },
    /** The visitor's Play and Pause (not the hidden-tab pause): listening follows them. */
    setPlaying(playing) {
      if (!active()) return;
      if (playing) session.play();
      else session.pause();
    },
    /** The softest sound that counts, in dBFS: for the session that runs, and for later ones. */
    setSoundGate(db) {
      soundGate = db;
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
