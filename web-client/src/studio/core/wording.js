// The studio's texts that depend on where it runs. These are the website's. The apps are built with src/app/wording.js in
// their place, which exports the same names (specs/008-csharp-maui/contracts/app-web-build.md § wording.js).
// NO IMPORTS: build/openGraph.js loads the catalog, and with it this file, in Node.

export const SOUND_PATH_RATE =
  "The sound is sent to this site's server, where the FFTW library splits it into frequencies 86 times a second; nothing is stored there.";
export const SOUND_PATH = "The sound is sent to this site's server, where the FFTW library splits it into frequencies; nothing is stored there.";

export const FLUID_SUMMARY = "Play music, sing or speak: the server analyses what your microphone hears with FFTW, and the fluid moves with it.";
export const DUNES_SUMMARY =
  "Play music, sing or speak: what your microphone hears, analysed on the server with FFTW, moves the sand of dark, steadily passing dunes: bass the big grains, treble the fine ones.";

export const CONNECTION_TITLE = "WebSocket /fft (PCM)";
export const CONNECTION_NOTE = "Audio sent to this site's server for analysis, and the spectra that came back.";
export const GESTURE_TEXT = "The browser is waiting for a click to start listening.";

/** By failure code (audio/messages.js). `retry`: whether a "Try again" button can help. */
export const AUDIO_MESSAGES = {
  unsupported: { text: "This browser can't capture audio from the page, so this visualization can't listen. The other visualizations still work.", retry: false },
  "mic-insecure": { text: "The microphone only works on the secure (https) address of this site.", retry: false },
  "mic-denied": { text: "Microphone access was blocked. Allow it in the browser's site settings.", retry: true },
  "mic-missing": { text: "No microphone was found.", retry: true },
  undecodable: { text: "This file couldn't be played. Try an MP3, M4A, OGG, WAV or FLAC file.", retry: false },
  "too-short": { text: "This file is too short to analyse.", retry: false },
  unreachable: { text: "The audio analysis server isn't available right now.", retry: true },
  busy: { text: "The audio analysis server is busy. Try again in a minute.", retry: true },
  refused: { text: "The audio analysis server refused this page.", retry: false },
  lost: { text: "The connection to the audio analysis server was lost.", retry: true },
};

export const SAVED_NOT_HERE = "That saved visualization isn't in this browser. Saved visualizations stay in the browser they were saved in.";
export const MINE_UNAVAILABLE = "This browser doesn't allow saving here, so nothing can be listed.";
export const MINE_EMPTY =
  "Open a visualization, change its settings, and press Save. Saved visualizations stay in this browser. To bring them from another one, use Export there and Import here.";
export const SAVE_HELP = "Saved in this browser only. Use Export to move it to another device.";
export const STORAGE_FULL = "Your browser's storage for this site is full. Delete some saved visualizations or export this one to a file.";
export const STORAGE_BLOCKED = "This browser doesn't allow saving here (private browsing or blocked storage). Export to a file instead.";

export const FULLSCREEN_REFUSED = "Full screen isn't available here, or the browser blocked it.";
export const RECORD_UNSUPPORTED = "Video recording is not supported in this browser.";
export const RECORD_HIDDEN = "Recording cancelled: the tab was hidden.";
/** Where the licences of the app's libraries are. The website has none to show. */
export const LICENCES = null;
export const NO_WEBGL =
  "This visualization needs graphics acceleration (WebGL), which isn't available in this browser or on this device. The other visualizations still work.";
export const NO_WEBGL2_DUNES = "The dunes need WebGL 2, which this browser or device doesn't offer. The other visualizations still work.";
