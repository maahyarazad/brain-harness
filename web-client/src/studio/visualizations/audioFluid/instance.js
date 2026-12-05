// The "Audio-reactive fluid" instance (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §4): the
// fluid simulation, driven by the microphone: it reacts to voice only. With no source, or when nothing is said,
// nothing is added, so the fluid settles and empties. (The demonstration pulse runs only for the catalog
// picture, through the hidden `demo` setting.) The fluid and the session factory are passed in, so this runs in
// jsdom tests with fakes.
import { createMapping } from "./mapping.js";
import { demoFrame } from "./demo.js";
import { lutColorAt, strokeColor } from "../fluid/kernel.js";
import { audioSupported } from "../../audio/audioSession.js";
import { messageFor } from "../../audio/messages.js";
import { VIVID_PALETTES } from "../../core/palettes.js";
import { downloadBlob, fileStamp, slugify } from "../../core/exportFile.js";

export const DEMO_STRENGTH = 0.4;
const READOUT_EVERY = 30; // renders between readouts: about twice a second at 60 fps, slow enough to read
const DROP_NOTICE_MS = 10000;
export const NO_SOURCE = "off — press Microphone and speak";
export const SOURCE_TITLE = "Microphone";
export const SKIPPED_NOTE = "Some audio was skipped to keep up; the picture stays in sync.";
export const NO_DATA_NOTE = "No data yet: use the microphone first.";
export const GESTURE_TEXT = "The browser is waiting for a click to start listening.";
const KEYS = { m: "mic", s: "stop", d: "download" };
/**
 * The fluid's own settings, fixed (the visualization offers only the palette): motion and ink fade within a
 * couple of seconds, so the picture is still and empty soon after the voice stops.
 */
export const FLUID_VALUES = { curl: 25, velocityDissipation: 0.6, densityDissipation: 1.2, splatRadius: 0.25 };
/** The config the fluid sees: the fixed fluid values plus the studio's (palette, …). */
export const withFluidValues = (config) => ({ ...config, values: { ...FLUID_VALUES, ...config.values } });
const ACTIVE = new Set(["preparing", "connecting", "playing", "paused"]);
export const DETAILS_TITLE = "WebSocket /fft (PCM)";
const HOP_MS = (512 / 44100) * 1000; // one chunk of audio: 11.6 ms
const CONNECTION = { preparing: "connecting", connecting: "connecting", playing: "open", paused: "open (paused)", failed: "failed", stopped: "closed" };
/** Always two decimals ("1.00", not "1"), so the status line keeps its width as the levels change. */
const level = (x) => (Math.round(x * 100) / 100).toFixed(2);

/**
 * @param {object} o
 * @param {object} o.config the studio config ({ values, seed })
 * @param {object} o.ctx the module context
 * @param {object} o.fluid a fluid instance made with { opening: false } (step, render, inject, update, reset, resize, setQuality, pointer, destroy)
 * @param {(options: object) => object} o.createSession audioSession.createAudioSession, or a fake
 * @param {object} o.deps the browser audio deps (passed on to the session)
 */
/**
 * Palette position → colour for new ink. The mapping takes colours from 25%–95% of a palette (skipping the
 * near-black start of the studio's usual palettes); the vivid palettes have no dark end, so that range is
 * spread over the whole palette and every one of their five colours is used.
 */
export function colorAtFor(name, lut) {
  const at = lutColorAt(lut);
  if (!VIVID_PALETTES.has(name)) return at;
  return (t) => at(Math.min(1, Math.max(0, (t - 0.25) / 0.7)));
}

export function createAudioFluidInstance({ config, ctx, fluid, createSession, deps, now = () => Date.now() }) {
  let cfg = config;
  let colorAt = colorAtFor(cfg.values.palette, ctx.palette(cfg.values.palette));
  const mapping = createMapping();
  let session = null;
  let lastStore = null;
  let lastRequests = null; // the last session's counts, kept on screen after Stop (null: none yet, shown as a dash)
  let lastLatency = null;
  let lastConnection = "not connected";
  let demoStep = 0;
  let pulled = false;
  let renders = 0;
  let lastDropNotice = -Infinity;
  let destroyed = false;
  const supported = audioSupported(deps);

  const active = () => session && ACTIVE.has(session.state);

  /**
   * The WebSocket panel below the status line: how many audio chunks went to /fft and how many spectra came back
   * (one per chunk). Each waiting chunk is 11.6 ms of audio, so "waiting ≈ ms" is roughly the round trip.
   */
  function reportDetails() {
    if (session) {
      lastConnection = CONNECTION[session.state] ?? session.state;
      lastRequests = session.requests ?? lastRequests;
      // Latency is only known once a response has arrived.
      if (lastRequests?.received > 0) lastLatency = Math.round(session.latencyMs);
    }
    const r = lastRequests;
    // Below the playback controls, always shown: what is listening, how late the answers are, and the levels.
    // The levels and spectra per second are dashes (null) unless audio is streaming.
    const state = session && session.state !== "playing" && session.state !== "stopped" ? ` (${session.state})` : "";
    const streaming = session?.state === "playing";
    const lv = mapping.levels;
    ctx.reportDetails?.({
      slot: "controls",
      title: SOURCE_TITLE,
      stats: {
        source: active() ? `${session.label}${state}` : NO_SOURCE,
        latencyMs: lastLatency,
        bass: streaming ? level(lv.bass) : null,
        mid: streaming ? level(lv.mid) : null,
        treble: streaming ? level(lv.treble) : null,
        framesPerSecond: streaming ? Math.round(session.framesPerSecond) : null,
      },
    });
    ctx.reportDetails?.({
      title: DETAILS_TITLE,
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

  /** Everything is in the two panels; the status line below the actions stays for notices only. */
  function report() {
    reportDetails();
  }

  function onState(s, info) {
    if (destroyed) return;
    if (s === "playing") ctx.clearMessage();
    else if (s === "failed") {
      const m = messageFor(info?.error?.code);
      ctx.showMessage(m.retry ? { text: m.text, actionLabel: "Try again", onAction: () => retry() } : { text: m.text });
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
      if (session) lastStore = session.store ?? lastStore;
      mapping.reset();
      demoStep = 0;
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

  function startSession(kind) {
    stopSession();
    lastRequests = null; // a new session starts its own counts
    lastLatency = null;
    mapping.reset();
    ctx.clearMessage();
    session = createSession({ kind, deps, onState, onDrop });
    ctx.requestPlay();
    session.start();
    report();
  }

  function stopSession() {
    if (!session) return;
    lastStore = session.store ?? lastStore;
    lastRequests = session.requests ?? lastRequests;
    if (lastRequests?.received > 0) lastLatency = Math.round(session.latencyMs);
    lastConnection = "closed";
    const s = session;
    session = null;
    s.stop();
    mapping.reset();
    demoStep = 0;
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
        break;
    }
  }

  if (!supported) unsupportedMessage();
  report();

  return {
    path: "gpu",
    handleUnrecovered: () => fluid.handleUnrecovered?.(),
    step() {
      let frames;
      let strength = 1;
      if (active()) {
        // Due frames are taken once per animation frame; extra steps in the same frame (speed > 1×) get none.
        frames = pulled || session.state !== "playing" ? [] : session.takeDue();
        pulled = true;
      } else if (cfg.values.demo) {
        frames = [demoFrame(demoStep++, cfg.seed)];
        strength = DEMO_STRENGTH;
      } else {
        frames = []; // no source: still and empty
      }
      const splats = mapping.step(frames, cfg.values, ctx.rng, { strength, colorAt, strokeColor });
      if (splats.length) fluid.inject(splats);
      fluid.step();
    },
    render() {
      fluid.render();
      pulled = false;
      if (++renders % READOUT_EVERY === 0) report();
    },
    update(c, changed = [], meta) {
      cfg = c;
      if (changed.includes("palette")) colorAt = colorAtFor(c.values.palette, ctx.palette(c.values.palette));
      fluid.update(withFluidValues(c), changed, meta);
    },
    reset() {
      fluid.reset();
      mapping.reset();
      demoStep = 0;
    },
    resize(...args) {
      fluid.resize(...args);
    },
    setQuality(level) {
      fluid.setQuality(level);
    },
    action,
    /** The visitor's Play and Pause (not the hidden-tab pause): the music follows them. */
    setPlaying(playing) {
      if (!active()) return;
      if (playing) session.play();
      else session.pause();
    },
    pointer(ev) {
      if (ev.type === "key") {
        const id = KEYS[String(ev.key ?? "").toLowerCase()];
        if (!id) return false;
        action(id);
        return true;
      }
      return fluid.pointer(ev);
    },
    destroy() {
      destroyed = true;
      const s = session;
      session = null;
      s?.stop();
      fluid.destroy();
    },
    ...(import.meta.env.MODE !== "production"
      ? {
          __debug: {
            get fluid() {
              return fluid.__debug;
            },
            mapping,
            get session() {
              return session;
            },
          },
        }
      : {}),
  };
}
