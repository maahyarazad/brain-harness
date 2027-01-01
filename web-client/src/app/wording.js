// The app's version of src/studio/core/wording.js: the same names, for a program that needs no website
// (specs/008-csharp-maui/contracts/app-web-build.md § wording.js).
import { platform } from "./bridge.js";

const SYSTEM = platform();
/** An app without FFTW must not name it: its studio is built with VITE_USE_FFTW=false (app/pack.ps1 -WithoutFftw). */
const FFTW = import.meta.env.VITE_USE_FFTW !== "false";
const SPLITTER = FFTW ? "The FFTW library" : "The app";
const WITH_FFTW = FFTW ? " with FFTW" : "";

export const SOUND_PATH_RATE = `${SPLITTER} splits the sound into frequencies 86 times a second, on this device. Nothing is sent or stored.`;
export const SOUND_PATH = `${SPLITTER} splits the sound into frequencies, on this device. Nothing is sent or stored.`;

export const FLUID_SUMMARY = `Play music, sing or speak: what your microphone hears is analysed on this device${WITH_FFTW}, and the fluid moves with it.`;
export const DUNES_SUMMARY = `Play music, sing or speak: what your microphone hears, analysed on this device${WITH_FFTW}, moves the sand of dark, steadily passing dunes: bass the big grains, treble the fine ones.`;

export const CONNECTION_TITLE = FFTW ? "FFTW on this device" : "Sound analysis on this device";
export const CONNECTION_NOTE = "Sound analysed by the app, and the spectra the picture received.";
export const GESTURE_TEXT = "Press Play to start listening.";

/** Where each system lets the person allow the microphone. */
const DENIED = {
  windows: "Windows doesn't let this app use the microphone. Allow it in Settings, Privacy & security, Microphone: turn on access for desktop apps.",
  android: "The app may not use the microphone. Allow it in Android's settings, under Apps, Visualization Playground, Permissions.",
  mac: "The app may not use the microphone. Allow it in System Settings, Privacy & Security, Microphone.",
  ios: "The app may not use the microphone. Allow it in Settings, under Visualization Playground.",
};

export const AUDIO_MESSAGES = {
  "mic-denied": { text: DENIED[SYSTEM] ?? "The app may not use the microphone. Allow it in the system's settings.", retry: true },
  "mic-missing": { text: "No microphone was found.", retry: true },
  busy: { text: `Another ${SYSTEM === "ios" ? "app" : "program"} is using the microphone. Close it, then try again.`, retry: true },
  lost: { text: "The microphone stopped working.", retry: true },
  unreachable: { text: "The sound analysis could not start.", retry: true },
  // These cannot happen in the app. They are here so that both versions know the same codes.
  unsupported: { text: "This device can't listen, so this visualization can't either. The other visualizations still work.", retry: false },
  "mic-insecure": { text: "The microphone can't be used here.", retry: false },
  undecodable: { text: "This file couldn't be played.", retry: false },
  "too-short": { text: "This file is too short to analyse.", retry: false },
  refused: { text: "The sound analysis refused to start.", retry: false },
};

export const SAVED_NOT_HERE = "That saved visualization isn't in this app. Saved visualizations stay on the device they were saved on.";
export const MINE_UNAVAILABLE = "This app can't save on this device, so nothing can be listed.";
export const MINE_EMPTY =
  "Open a visualization, change its settings, and press Save. Saved visualizations stay on this device. To bring them from another one, use Export there and Import here.";
export const SAVE_HELP = "Saved in this app only. Use Export to move it to another device.";
export const STORAGE_FULL = "This app's storage is full. Delete some saved visualizations or export this one to a file.";
export const STORAGE_BLOCKED = "This app can't save on this device. Export to a file instead.";

/** The studio's build puts app/licences.txt there (build/appBuild.js). */
export const LICENCES = "/licences.txt";

export const FULLSCREEN_REFUSED = "Full screen isn't available right now.";
export const RECORD_UNSUPPORTED = "This device can't record video.";
export const RECORD_HIDDEN = "Recording cancelled: the app was hidden.";
export const NO_WEBGL = "This visualization needs graphics acceleration (WebGL), which isn't available on this device. The other visualizations still work.";
export const NO_WEBGL2_DUNES = "The dunes need WebGL 2, which this device doesn't offer. The other visualizations still work.";
