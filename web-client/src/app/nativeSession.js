// The app's version of src/studio/audio/audioSession.js: the app listens and analyses, and the spectra come as messages
// (specs/008-csharp-maui/contracts/app-bridge.md § Listening, data-model.md § 5). The session object is the website's, so
// audioController.js and the visualizations work unchanged. The page and the app share the system's clock, so the
// latency is a subtraction (research R17).
import { on, send } from "./bridge.js";
import { createFeatureExtractor } from "../studio/audio/features.js";
import { createFeatureStore } from "../studio/audio/featureStore.js";

/** The website's name. The app opens the microphone itself, without the system's sound effects. */
export const MIC_CONSTRAINTS = null;

const MAX_QUEUE = 400; // about 4.6 s: anything older is useless to the picture
const LATE_MS = 500;
const WINDOW_MS = 1000;
const CODES = new Set(["mic-denied", "mic-missing", "busy", "lost", "unreachable"]);

let lastSession = 0;

/** The website's name: here the messages and the clock. */
export const browserAudioDeps = () => ({ on, send, now: () => Date.now() });

export const audioSupported = (deps) => Boolean(deps?.send);

/** base64url → float32 values (little-endian, as every device of the app is). */
export function decodeFloats(text) {
  const bytes = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes.charCodeAt(i);
  return new Float32Array(out.buffer, 0, out.length >> 2);
}

function median(numbers) {
  if (!numbers.length) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/**
 * @param {object} o
 * @param {(state: string, info: object) => void} [o.onState]
 * @param {(drop: object) => void} [o.onDrop] spectra are missing
 * @param {() => number} [o.voiceGate] the voice detector's gate (features.js)
 * @param {object} [o.deps] browserAudioDeps(), or fakes
 */
export function createAudioSession({ kind = "mic", onState = () => {}, onDrop = () => {}, voiceGate, deps = browserAudioDeps() } = {}) {
  const label = "Microphone";
  let state = "idle";
  let info = { label, kind };
  let number = 0; // the session's number in the messages
  let wanted = false; // started and not paused by the person
  let offs = [];

  let config = null;
  let extract = null;
  let store = null;
  let queue = []; // { frame, end }
  let recent = []; // { arrival, latency }, the last second

  let next = 0; // the number of the next spectrum
  let baseTime = 0; // seconds before this session number, after Try again
  const total = { sent: 0, received: 0, dropped: 0 }; // of earlier session numbers
  let hops = 0;
  let received = 0;
  let dropped = 0;

  function setState(s, extra = {}) {
    state = s;
    info = { ...info, ...extra };
    if (s !== "failed") delete info.error;
    onState(s, info);
  }

  const live = () => state === "preparing" || state === "playing" || state === "paused";
  const mine = (fn) => (message) => {
    if (message.session === number && live()) fn(message);
  };

  function onMicState({ state: s, config: c, code }) {
    if (s === "on") {
      if (!config && c) {
        config = c;
        store ??= createFeatureStore({ sampleRate: c.sampleRate, fftSize: c.fftSize, hopSize: c.hopSize, source: { kind, label } });
        extract = createFeatureExtractor({ ...c, voiceGate });
      }
      if (wanted && config && state !== "playing") setState("playing", { needsGesture: false });
    } else if (s === "paused") {
      if (state !== "paused") setState("paused");
    } else if (s === "failed") {
      close();
      setState("failed", { error: { code: CODES.has(code) ? code : "unreachable" } });
    }
  }

  function onSpectra({ first, count, hops: analysed, at, data }) {
    if (!config || first + count <= next) return;
    const values = decodeFloats(data);
    if (values.length !== count * config.bins) return;
    hops = Math.max(hops, analysed);
    const gap = first - next;
    if (gap > 0) {
      dropped += gap;
      onDrop({ type: "drop", where: "output", frames: gap });
    }
    const hop = config.hopSize / config.sampleRate;
    const arrival = deps.now();
    for (let i = Math.max(0, -gap); i < count; i++) {
      const frame = extract(values.subarray(i * config.bins, (i + 1) * config.bins), baseTime + (first + i) * hop);
      const end = at - (count - 1 - i) * hop * 1000;
      queue.push({ frame, end });
      store.append(frame);
      received++;
      recent.push({ arrival, latency: Math.max(0, arrival - end) });
      session.onFrame?.(frame);
    }
    next = first + count;
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
    prune(arrival);
  }

  function prune(now) {
    const from = recent.findIndex((r) => r.arrival > now - WINDOW_MS);
    if (from !== 0) recent = from < 0 ? [] : recent.slice(from);
  }

  /** Ends this session number: later messages with it are ignored. */
  function close() {
    offs.forEach((off) => off());
    offs = [];
    queue = [];
    recent = [];
    wanted = false;
  }

  function open() {
    total.sent += hops;
    total.received += received;
    total.dropped += dropped;
    if (config) baseTime += (next * config.hopSize) / config.sampleRate;
    config = null;
    hops = received = dropped = next = 0;
    number = ++lastSession;
    wanted = true;
    offs = [deps.on("mic.state", mine(onMicState)), deps.on("mic.spectra", mine(onSpectra))];
    setState("preparing");
    if (deps.send({ t: "mic.start", session: number }) === false) onMicState({ state: "failed", code: "unreachable" });
  }

  const session = {
    kind,
    label,
    async start() {
      if (state === "idle") open();
    },
    async retry() {
      if (state === "failed") open();
    },
    pause() {
      if (!wanted || !live()) return;
      wanted = false;
      deps.send({ t: "mic.pause", session: number });
      if (state !== "paused") setState("paused");
    },
    async play() {
      if (wanted || state !== "paused") return;
      wanted = true;
      setState("preparing");
      deps.send({ t: "mic.resume", session: number });
    },
    stop({ reason } = {}) {
      if (state === "stopped") return;
      if (live()) deps.send({ t: "mic.stop", session: number });
      close();
      setState("stopped", { reason });
    },
    /** What arrived since the last call, in order. Of what is very late only the newest is worth showing. */
    takeDue(now = deps.now()) {
      const items = queue;
      queue = [];
      const firstFresh = items.findIndex((item) => now - item.end <= LATE_MS);
      return items.slice(firstFresh < 0 ? -1 : Math.max(0, firstFresh - 1)).map((item) => item.frame);
    },
    onFrame: null,
    get state() {
      return state;
    },
    get info() {
      return info;
    },
    get delay() {
      return 0;
    },
    get latencyMs() {
      return median(recent.map((r) => r.latency));
    },
    get framesPerSecond() {
      prune(deps.now());
      return recent.length;
    },
    get framesReceived() {
      return total.received + received;
    },
    get requests() {
      return {
        sent: total.sent + hops,
        received: total.received + received,
        waiting: Math.max(0, hops - received - dropped),
        dropped: total.dropped + dropped,
      };
    },
    get store() {
      return store;
    },
  };
  return session;
}
