// Messages between this page and the app around it (specs/008-csharp-maui/contracts/app-bridge.md). Every message is one
// JSON text: { t: "name", … }. MAUI's /_framework/hybridwebview.js provides window.HybridWebView and the window event.

const HELLO_WITHIN_MS = 2000;
const EVENT = "HybridWebViewMessageReceived";

const listeners = new Map(); // t → Set of functions
const waiting = new Map(); // id → resolve
let lastId = 0;
let started = null;
let hello = null;

/** "windows", "android", "mac" or "ios" (also the iPad). Before `hello`, or without one, it is guessed. */
export const platform = () => hello?.platform ?? guess(globalThis.navigator);

/** From the web view's name. An iPad calls itself a Mac there, but no Mac has a touch screen. */
function guess({ userAgent = "", maxTouchPoints = 0 } = {}) {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad/.test(userAgent)) return "ios";
  if (/Macintosh/.test(userAgent)) return maxTouchPoints > 1 ? "ios" : "mac";
  return "windows";
}

/** The app's version, or null before `hello`. */
export const version = () => hello?.version ?? null;

/** Sends a message. → false when there is no app to take it. */
export function send(message) {
  try {
    window.HybridWebView.SendRawMessage(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

/**
 * Sends a message that gets an answer. `done` never rejects: it is the app's `done` message, once.
 * @returns {{ id: number, done: Promise<{ ok: boolean, error?: string }> }}
 */
export function request(t, fields = {}) {
  const id = ++lastId;
  const done = new Promise((resolve) => waiting.set(id, resolve));
  if (!send({ t, id, ...fields })) finish({ id, ok: false, error: "no-app" });
  return { id, done };
}

/** Calls `fn(message)` for every message named `t`. Returns a function that ends it. */
export function on(t, fn) {
  if (!listeners.has(t)) listeners.set(t, new Set());
  listeners.get(t).add(fn);
  return () => listeners.get(t).delete(fn);
}

function finish(message) {
  waiting.get(message.id)?.(message);
  waiting.delete(message.id);
}

function receive(event) {
  let message;
  try {
    message = JSON.parse(event.detail.message);
  } catch {
    return;
  }
  if (message?.t === "hello") hello = message;
  if (message?.t === "done") finish(message);
  for (const fn of [...(listeners.get(message?.t) ?? [])]) {
    try {
      fn(message);
    } catch (error) {
      console.error(error); // one listener's mistake does not keep the message from the others
    }
  }
}

/** Tells the app that this page listens, and waits for its `hello`, but not for ever. Later calls change nothing. */
export function startBridge() {
  started ??= new Promise((resolve) => {
    window.addEventListener(EVENT, receive);
    const timer = setTimeout(resolve, HELLO_WITHIN_MS);
    const off = on("hello", () => {
      off();
      clearTimeout(timer);
      resolve();
    });
    send({ t: "ready" });
  });
  return started;
}
