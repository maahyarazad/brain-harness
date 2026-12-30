// The app's version of src/studio/core/fullscreen.js: the app gives the page the whole screen, then the picture gets the
// whole page (app.css). The page changes only when the app has answered (specs/008-csharp-maui/contracts/app-bridge.md
// § Clipboard, picker, screen). None of these functions throws or rejects.
import { on, send } from "./bridge.js";

const CLASS = "app-fullscreen";
const ANSWER_WITHIN_MS = 2000;

export const FULLSCREEN_EVENTS = ["fullscreenchange"];

let current = null; // the element that fills the page
let entering = null; // { el, resolve } while the app has not answered
let leaving = null; // resolve
let listening = false;

function show(el) {
  if (current === el) return;
  current?.classList.remove(CLASS);
  current = el;
  current?.classList.add(CLASS);
  document.dispatchEvent(new Event("fullscreenchange"));
}

function onScreen({ full }) {
  if (full) {
    if (entering) entering.resolve(true);
    else if (!current) send({ t: "screen", full: false }); // an answer that came too late
    return;
  }
  // Also when the person left with the system's own means
  entering?.resolve(false);
  show(null);
  leaving?.();
}

function onKey(e) {
  if (e.key !== "Escape" || !current || e.defaultPrevented) return;
  e.preventDefault();
  exitFullscreen();
}

function listen() {
  if (listening) return;
  listening = true;
  on("screen", onScreen);
  document.addEventListener("keydown", onKey);
}

/** Resolves with what `start` is given, or with `otherwise` when the app does not answer. */
function answer(start, otherwise) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(otherwise), ANSWER_WITHIN_MS);
    start((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

export const fullscreenSupported = (el) => Boolean(el);

export const isFullscreen = (el) => Boolean(el) && current === el;

export async function enterFullscreen(el) {
  if (!el || entering) return { ok: false };
  listen();
  const full = await answer((resolve) => {
    entering = { el, resolve };
    if (!send({ t: "screen", full: true })) resolve(false);
  }, false);
  entering = null;
  if (full && !el.isConnected) {
    send({ t: "screen", full: false }); // the visualization was closed meanwhile
    return { ok: false };
  }
  if (full) show(el);
  return { ok: full };
}

export async function exitFullscreen() {
  if (!current) return;
  await answer((resolve) => {
    leaving = resolve;
    if (!send({ t: "screen", full: false })) resolve();
  });
  leaving = null;
  show(null); // without an answer the page still becomes normal again
}
