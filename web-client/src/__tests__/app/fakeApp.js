// The app's side of the bridge for tests: keeps what the page sent, and sends messages to the page.
import { readFileSync } from "node:fs";
import { vi } from "vitest";

export const examples = JSON.parse(readFileSync("../app/bridge-examples.json", "utf8"));
export const example = (side, find) => structuredClone(examples[side].find((m) => Object.entries(find).every(([k, v]) => m[k] === v)));

export function installApp() {
  const sent = [];
  const app = {
    sent,
    /** (message) => void: called for every message of the page */
    onMessage: null,
    say: (message) => sayText(JSON.stringify(message)),
    sayText,
    of: (t) => sent.filter((m) => m.t === t),
  };
  function sayText(text) {
    window.dispatchEvent(new CustomEvent("HybridWebViewMessageReceived", { detail: { message: text } }));
  }
  window.HybridWebView = {
    SendRawMessage(text) {
      const message = JSON.parse(text);
      sent.push(message);
      app.onMessage?.(message);
    },
  };
  return app;
}

export function removeApp() {
  delete window.HybridWebView;
}

/** Fresh copies of the app's modules (they keep state), with the bridge started. */
export async function startPage(app, { platform = "windows", hello = true } = {}) {
  vi.resetModules();
  const bridge = await import("../../app/bridge.js");
  const started = bridge.startBridge();
  if (hello) app.say({ t: "hello", platform, version: "1.2.3" });
  return { bridge, started };
}
