// Fakes for the browser APIs the audio pipeline uses (specs/006-sync-audio-visual/contracts/audio-client.md).
// They are passed in as `deps`, so no global is patched. Each records what was done to it.
import { vi } from "vitest";

class FakeParam {
  constructor(value) {
    this.value = value;
    this.calls = [];
  }
  setValueAtTime(v, t) {
    this.calls.push(["set", v, t]);
    this.value = v;
  }
  linearRampToValueAtTime(v, t) {
    this.calls.push(["ramp", v, t]);
    this.value = v;
  }
  cancelScheduledValues(t) {
    this.calls.push(["cancel", t]);
  }
}

export class FakeNode {
  constructor(ctx, kind) {
    this.context = ctx;
    this.kind = kind;
    this.connections = [];
    this.disconnected = false;
  }
  connect(target) {
    this.connections.push(target);
    return target;
  }
  disconnect() {
    this.disconnected = true;
    this.connections = [];
  }
}

export function createFakeAudioContextClass({ sampleRate = 48000, failWorklet = false } = {}) {
  const instances = [];
  class FakeAudioContext {
    constructor(options = {}) {
      this.options = options;
      this.sampleRate = sampleRate;
      this.state = "running";
      this.currentTime = 0;
      this.outputLatency = 0;
      this.baseLatency = 0;
      this.destination = new FakeNode(this, "destination");
      this.audioWorklet = {
        modules: [],
        addModule: vi.fn(async (url) => {
          if (failWorklet) throw new Error("worklet failed to load");
          this.audioWorklet.modules.push(String(url));
        }),
      };
      this.created = [];
      instances.push(this);
    }
    getOutputTimestamp() {
      return { contextTime: this.currentTime, performanceTime: FakeAudioContext.performanceNow() };
    }
    createMediaElementSource(el) {
      const n = new FakeNode(this, "mediaElementSource");
      n.mediaElement = el;
      this.created.push(n);
      return n;
    }
    createMediaStreamSource(stream) {
      const n = new FakeNode(this, "mediaStreamSource");
      n.mediaStream = stream;
      this.created.push(n);
      return n;
    }
    createDelay(maxDelayTime = 1) {
      const n = new FakeNode(this, "delay");
      n.maxDelayTime = maxDelayTime;
      n.delayTime = new FakeParam(0);
      this.created.push(n);
      return n;
    }
    createGain() {
      const n = new FakeNode(this, "gain");
      n.gain = new FakeParam(1);
      this.created.push(n);
      return n;
    }
    createAnalyser() {
      throw new Error("FR-016: the page must not analyse audio itself; the server's fft.c does");
    }
    async suspend() {
      this.state = "suspended";
    }
    async resume() {
      this.state = "running";
    }
    async close() {
      this.state = "closed";
    }
    nodes(kind) {
      return this.created.filter((n) => n.kind === kind);
    }
  }
  FakeAudioContext.instances = instances;
  FakeAudioContext.performanceNow = () => 0;
  return FakeAudioContext;
}

export function createFakeAudioWorkletNodeClass() {
  const instances = [];
  class FakeAudioWorkletNode extends FakeNode {
    constructor(ctx, name, options = {}) {
      super(ctx, "worklet");
      this.name = name;
      this.options = options;
      this.port = { onmessage: null, close: vi.fn(), postMessage: vi.fn() };
      ctx.created.push(this);
      instances.push(this);
    }
    /** Delivers a capture batch as the worklet would. */
    emit(samples, startFrame) {
      this.port.onmessage?.({ data: { samples, startFrame } });
    }
  }
  FakeAudioWorkletNode.instances = instances;
  return FakeAudioWorkletNode;
}

/** getUserMedia that allows, or throws an error with the given name. */
export function fakeGetUserMedia(result = "allow") {
  const fn = vi.fn(async (constraints) => {
    fn.constraints = constraints;
    if (result !== "allow") {
      const err = new Error(result);
      err.name = result;
      throw err;
    }
    const tracks = [{ kind: "audio", stopped: false, stop: vi.fn(function () { this.stopped = true; }) }];
    fn.stream = { getTracks: () => tracks, getAudioTracks: () => tracks, tracks };
    return fn.stream;
  });
  return fn;
}

/**
 * A WebSocket the test drives: it records what the page sends, and the test delivers the server's messages
 * (specs/006-sync-audio-visual/contracts/fft-websocket.md).
 */
export function createFakeWebSocketClass() {
  const instances = [];
  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.binaryType = "blob";
      this.bufferedAmount = 0;
      this.sent = [];
      this.closedWith = null;
      this.onopen = null;
      this.onmessage = null;
      this.onclose = null;
      this.onerror = null;
      instances.push(this);
    }
    send(data) {
      if (this.readyState !== 1) throw new Error("not open");
      this.sent.push(data);
    }
    close(code = 1000, reason = "") {
      if (this.readyState >= 2) return;
      this.closedWith = { code, reason };
      this.readyState = 3;
      this.onclose?.({ code, reason, wasClean: true });
    }
    // ---- test controls ----
    open() {
      this.readyState = 1;
      this.onopen?.({});
    }
    deliverText(obj) {
      this.onmessage?.({ data: typeof obj === "string" ? obj : JSON.stringify(obj) });
    }
    deliverBinary(floats) {
      const f = floats instanceof Float32Array ? floats : new Float32Array(floats);
      this.onmessage?.({ data: f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) });
    }
    /** Opens and sends the server's config message. */
    handshake(extra = {}) {
      this.open();
      this.deliverText({ type: "config", sampleRate: 44100, fftSize: 1024, hopSize: 512, bins: 513, frameBytes: 2052, format: "pcm", window: "hann", magnitude: "raw", ...extra });
    }
    serverClose(code, reason = "") {
      this.readyState = 3;
      this.onclose?.({ code, reason, wasClean: code !== 1006 });
    }
    failToConnect() {
      this.readyState = 3;
      this.onerror?.({});
      this.onclose?.({ code: 1006, reason: "", wasClean: false });
    }
  }
  FakeWebSocket.instances = instances;
  FakeWebSocket.CONNECTING = 0;
  FakeWebSocket.OPEN = 1;
  FakeWebSocket.CLOSING = 2;
  FakeWebSocket.CLOSED = 3;
  return FakeWebSocket;
}

export class FakeAudioElement {
  constructor({ playRejects = null } = {}) {
    this.src = "";
    this.preload = "";
    this.currentTime = 0;
    this.duration = NaN;
    this.paused = true;
    this.listeners = {};
    this.playRejects = playRejects;
    this.playCalls = 0;
    this.removedSrc = false;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= new Set()).add(fn);
  }
  removeEventListener(type, fn) {
    this.listeners[type]?.delete(fn);
  }
  dispatch(type) {
    for (const fn of [...(this.listeners[type] ?? [])]) fn({ type });
  }
  play() {
    this.playCalls++;
    if (this.playRejects) {
      const err = new Error(this.playRejects);
      err.name = this.playRejects;
      return Promise.reject(err);
    }
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name) {
    if (name === "src") {
      this.src = "";
      this.removedSrc = true;
    }
  }
  load() {}
}

/** A complete deps object for createAudioSession, with every fake reachable for assertions. */
export function createAudioDeps({
  sampleRate = 48000,
  failWorklet = false,
  mic = "allow",
  secure = true,
  playRejects = null,
  noWorklet = false,
} = {}) {
  const AudioContext = createFakeAudioContextClass({ sampleRate, failWorklet });
  const AudioWorkletNode = noWorklet ? undefined : createFakeAudioWorkletNodeClass();
  const WebSocket = createFakeWebSocketClass();
  const elements = [];
  let clock = 0;
  AudioContext.performanceNow = () => clock;
  const deps = {
    AudioContext,
    AudioWorkletNode,
    WebSocket,
    getUserMedia: fakeGetUserMedia(mic),
    isSecureContext: () => secure,
    createAudioElement: () => {
      const el = new FakeAudioElement({ playRejects });
      elements.push(el);
      return el;
    },
    createObjectURL: vi.fn(() => "blob:fake"),
    revokeObjectURL: vi.fn(),
    workletUrl: "capture.worklet.js",
    fftUrl: "ws://test/fft?format=pcm",
    now: () => clock,
  };
  return {
    deps,
    elements,
    /** Advances the fake performance clock (ms). Context time is set separately on the context. */
    advance(ms) {
      clock += ms;
    },
    get context() {
      return AudioContext.instances.at(-1);
    },
    get worklet() {
      return AudioWorkletNode?.instances.at(-1);
    },
    /** The latest WebSocket the session opened (each connection is a new one). */
    get socket() {
      return WebSocket.instances.at(-1);
    },
  };
}
