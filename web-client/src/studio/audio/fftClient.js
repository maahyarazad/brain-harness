// The browser side of the /fft WebSocket (specs/006-sync-audio-visual/contracts/fft-websocket.md,
// contracts/audio-client.md § fftClient.js). Text messages are control (config, drop); binary messages
// are spectra of exactly `frameBytes`. Restored on 2026-12-13 (research R31): both Sync Audio Visual
// visualizations stream the microphone to the server again, and fft.c analyses it there.

export class FftError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = "FftError";
    this.code = code;
  }
}

const CONFIG_TIMEOUT_MS = 5000;
/** Above this many bytes waiting to be sent (about 0.37 s of audio at 22,050 Hz), new chunks are dropped. */
export const MAX_CLIENT_BUFFERED = 32768;

/** The /fft URL on this page's host, or on the host of VITE_API_BASE_URL when that is set (as src/api.js). */
export function fftUrl(format = "pcm", { base = import.meta.env?.VITE_API_BASE_URL ?? "", location = globalThis.location } = {}) {
  const origin = base ? new URL(base, location?.href ?? "http://localhost") : new URL(location?.href ?? "http://localhost");
  const scheme = origin.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${origin.host}/fft?format=${encodeURIComponent(format)}`;
}

/** Maps a close event to the error the session reports (null for our own close). */
export function closeError(code, reason, { gotConfig }) {
  if (!gotConfig) {
    if (code === 1013) return new FftError("busy", "The audio analysis server is busy.");
    if (code === 1008 && /origin/i.test(reason)) return new FftError("refused", "The audio analysis server refused this page.");
    return new FftError("unreachable", "The audio analysis server isn't available.");
  }
  if (code === 1000 && reason === "idle") return new FftError("idle", "Closed after a pause.");
  if (code === 1013) return new FftError("busy", "The audio analysis server is busy.");
  if (code === 1008) return new FftError("refused", "The audio analysis server refused this page.");
  return new FftError("lost", "The connection to the audio analysis server was lost.");
}

/**
 * Opens a connection to /fft.
 * @returns {{ ready: Promise<object>, onSpectrum: Function|null, onDrop: Function|null, onClose: Function|null,
 *             send(samples: Float32Array): boolean, close(): void, readonly config: object|null }}
 */
export function connectFft({ url, WebSocketImpl = globalThis.WebSocket, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  if (!WebSocketImpl) throw new FftError("unsupported", "WebSockets are not available.");
  let config = null;
  let closedByUs = false;
  let finished = false;
  let resolveReady;
  let rejectReady;
  const ready = new Promise((res, rej) => {
    resolveReady = res;
    rejectReady = rej;
  });
  ready.catch(() => {}); // the caller may never await it

  const client = {
    ready,
    onSpectrum: null,
    onDrop: null,
    onClose: null,
    get config() {
      return config;
    },
    send(samples) {
      if (finished || !config || !ws || ws.readyState !== 1) return false;
      if (ws.bufferedAmount > MAX_CLIENT_BUFFERED) return false;
      ws.send(samples.byteOffset === 0 && samples.byteLength === samples.buffer.byteLength ? samples.buffer : samples.slice().buffer);
      return true;
    },
    close() {
      if (finished) return;
      closedByUs = true;
      finish(null);
      try {
        ws.close(1000, "client stop");
      } catch {
        /* already closed */
      }
    },
  };

  let ws = null;
  let timer = null;
  try {
    ws = new WebSocketImpl(url);
  } catch {
    queueMicrotask(() => finish(new FftError("unreachable", "The audio analysis server isn't available.")));
    return client;
  }
  ws.binaryType = "arraybuffer";

  timer = setTimer(() => {
    if (!config) {
      finish(new FftError("unreachable", "The audio analysis server did not answer."));
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
  }, CONFIG_TIMEOUT_MS);

  function finish(err) {
    if (finished) return;
    finished = true;
    if (timer !== null) clearTimer(timer);
    if (!config) rejectReady(err ?? new FftError("unreachable", "Closed before the server answered."));
    client.onClose?.(closedByUs ? null : err);
  }

  ws.onmessage = (ev) => {
    if (finished) return;
    if (typeof ev.data === "string") {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg?.type === "config" && !config) {
        config = msg;
        clearTimer(timer);
        resolveReady(msg);
      } else if (msg?.type === "drop") {
        client.onDrop?.(msg);
      }
      return;
    }
    if (!config) return;
    const buf = ev.data;
    if (!(buf instanceof ArrayBuffer) || buf.byteLength !== config.frameBytes) {
      finish(new FftError("protocol", `Unexpected spectrum size ${buf?.byteLength}`));
      try {
        ws.close(1002, "protocol");
      } catch {
        /* ignore */
      }
      return;
    }
    client.onSpectrum?.(new Float32Array(buf));
  };
  ws.onerror = () => {};
  ws.onclose = (ev) => finish(closedByUs ? null : closeError(ev?.code, ev?.reason ?? "", { gotConfig: Boolean(config) }));

  return client;
}
