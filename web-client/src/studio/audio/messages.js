// What the visitor reads when an audio source cannot start or stops working
// (specs/006-sync-audio-visual/contracts/audio-client.md § Failure codes and messages, spec Story 5).
// `retry`: whether a "Try again" button can help.
//
// Revised 2026-12-13 (research R31): the studio streams to the server again, so the server's codes (unreachable,
// busy, refused, lost) are back. The microphone messages still offer no audio file, because the studio has none.

const MESSAGES = {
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

/** The message for a failure code (an unknown code reads as "unreachable"). */
export function messageFor(code) {
  return MESSAGES[code] ?? MESSAGES.unreachable;
}

export const FAILURE_CODES = Object.keys(MESSAGES);
