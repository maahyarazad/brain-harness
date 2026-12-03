// The "Audio-reactive fluid" instance (specs/006-sync-audio-visual/contracts/audio-fluid-module.md §4): the
// fluid simulation, driven by feature frames from an audio session (or by the demonstration pulse when there
// is none). The fluid and the session factory are passed in, so this runs in jsdom tests with fakes.
import { createMapping } from "./mapping.js";
import { demoFrame } from "./demo.js";
import { lutColorAt, strokeColor } from "../fluid/kernel.js";
import { audioSupported } from "../../audio/audioSession.js";
import { messageFor } from "../../audio/messages.js";
import { downloadBlob, fileStamp, slugify } from "../../core/exportFile.js";

export const DEMO_STRENGTH = 0.4;
const READOUT_EVERY = 15; // renders between readouts: about 4 a second at 60 fps
const DROP_NOTICE_MS = 10000;
export const NO_SOURCE = "none — choose Microphone or Audio file";
export const SKIPPED_NOTE = "Some audio was skipped to keep up; the picture stays in sync.";
export const NO_DATA_NOTE = "No data yet: play a file or use the microphone first.";
export const GESTURE_TEXT = "The browser is waiting for a click to start the music.";
const KEYS = { m: "mic", f: "file", s: "stop", d: "download" };
const ACTIVE = new Set(["preparing", "connecting", "playing", "paused"]);
const round2 = (x) => Math.round(x * 100) / 100;

/**
 * @param {object} o
 * @param {object} o.config the studio config ({ values, seed })
 * @param {object} o.ctx the module context
 * @param {object} o.fluid a fluid instance made with { opening: false } (step, render, inject, update, reset, resize, setQuality, pointer, destroy)
 * @param {(options: object) => object} o.createSession audioSession.createAudioSession, or a fake
 * @param {object} o.deps the browser audio deps (only AudioContext is used here, for the file-picker click)
 */
export function createAudioFluidInstance({ config, ctx, fluid, createSession, deps, document = globalThis.document, now = () => Date.now() }) {
  let cfg = config;
  let colorAt = lutColorAt(ctx.palette(cfg.values.palette));
  const mapping = createMapping();
  let session = null;
  let lastStore = null;
  let demoStep = 0;
  let pulled = false;
  let renders = 0;
  let lastDropNotice = -Infinity;
  let input = null;
  let pendingContext = null;
  let destroyed = false;
  const supported = audioSupported(deps);

  const active = () => session && ACTIVE.has(session.state);

  function report() {
    if (!active()) {
      ctx.reportStats({ source: NO_SOURCE });
      return;
    }
    const lv = mapping.levels;
    const state = session.state === "playing" ? "" : ` (${session.state})`;
    const stats = { source: `${session.label}${state}` };
    if (session.kind === "file") stats.syncDelayMs = Math.round(session.delay * 1000);
    else stats.latencyMs = Math.round(session.latencyMs);
    stats.bass = round2(lv.bass);
    stats.mid = round2(lv.mid);
    stats.treble = round2(lv.treble);
    stats.framesPerSecond = Math.round(session.framesPerSecond);
    ctx.reportStats(stats);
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

  function startSession(kind, file = null, audioContext = null) {
    stopSession();
    mapping.reset();
    ctx.clearMessage();
    session = createSession({ kind, file, audioContext, deps, onState, onDrop });
    ctx.requestPlay();
    session.start();
    report();
  }

  function stopSession() {
    if (!session) return;
    lastStore = session.store ?? lastStore;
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

  function createInput() {
    const el = document.createElement("input");
    el.type = "file";
    el.accept = "audio/*";
    el.style.display = "none";
    el.addEventListener("change", () => {
      const file = el.files?.[0];
      el.value = "";
      if (!file) return;
      const ac = pendingContext;
      pendingContext = null;
      startSession("file", file, ac);
    });
    document.body.appendChild(el);
    return el;
  }

  function pickFile() {
    if (!supported) return unsupportedMessage();
    // An AudioContext made inside this click may start playing later; one made when the file is chosen may not.
    if (!pendingContext || pendingContext.state === "closed") {
      try {
        pendingContext = new deps.AudioContext({ latencyHint: "interactive" });
        pendingContext.resume?.()?.catch?.(() => {});
      } catch {
        pendingContext = null;
      }
    }
    input ??= createInput();
    input.click();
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
      case "file":
        pickFile();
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
      } else {
        frames = [demoFrame(demoStep++, cfg.seed)];
        strength = DEMO_STRENGTH;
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
      if (changed.includes("palette")) colorAt = lutColorAt(ctx.palette(c.values.palette));
      fluid.update(c, changed, meta);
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
      if (pendingContext && pendingContext.state !== "closed") pendingContext.close?.()?.catch?.(() => {});
      pendingContext = null;
      input?.remove();
      input = null;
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
