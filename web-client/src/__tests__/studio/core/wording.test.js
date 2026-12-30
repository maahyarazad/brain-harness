// The website's texts, letter by letter, as they were before they moved into core/wording.js
// (specs/008-csharp-maui, FR-001: the website does not change). The app has its own (app/wording.js).
import { expect, test } from "vitest";
import * as wording from "../../../studio/core/wording.js";

const TEXTS = {
  SOUND_PATH_RATE:
    "The sound is sent to this site's server, where the FFTW library splits it into frequencies 86 times a second; nothing is stored there.",
  SOUND_PATH:
    "The sound is sent to this site's server, where the FFTW library splits it into frequencies; nothing is stored there.",
  FLUID_SUMMARY:
    "Speak or sing into your microphone: the server analyses your voice with FFTW and the fluid moves with it.",
  DUNES_SUMMARY:
    "Speak or sing into your microphone: your voice, analysed on the server with FFTW, moves the sand of dark, steadily passing dunes: bass the big grains, treble the fine ones.",
  CONNECTION_TITLE:
    "WebSocket /fft (PCM)",
  CONNECTION_NOTE:
    "Audio sent to this site's server for analysis, and the spectra that came back.",
  LICENCES: null, // only the apps show licences
  GESTURE_TEXT:
    "The browser is waiting for a click to start listening.",
  SAVED_NOT_HERE:
    "That saved visualization isn't in this browser. Saved visualizations stay in the browser they were saved in.",
  MINE_UNAVAILABLE:
    "This browser doesn't allow saving here, so nothing can be listed.",
  MINE_EMPTY:
    "Open a visualization, change its settings, and press Save. Saved visualizations stay in this browser. To bring them from another one, use Export there and Import here.",
  SAVE_HELP:
    "Saved in this browser only. Use Export to move it to another device.",
  STORAGE_FULL:
    "Your browser's storage for this site is full. Delete some saved visualizations or export this one to a file.",
  STORAGE_BLOCKED:
    "This browser doesn't allow saving here (private browsing or blocked storage). Export to a file instead.",
  FULLSCREEN_REFUSED:
    "Full screen isn't available here, or the browser blocked it.",
  RECORD_UNSUPPORTED:
    "Video recording is not supported in this browser.",
  RECORD_HIDDEN:
    "Recording cancelled: the tab was hidden.",
  NO_WEBGL:
    "This visualization needs graphics acceleration (WebGL), which isn't available in this browser or on this device. The other visualizations still work.",
  NO_WEBGL2_DUNES:
    "The dunes need WebGL 2, which this browser or device doesn't offer. The other visualizations still work.",
  AUDIO_MESSAGES: {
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
  },
};

test("the website says what it said before", () => {
  expect({ ...wording }).toEqual(TEXTS);
});
