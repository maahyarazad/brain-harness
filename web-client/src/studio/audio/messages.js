// What the visitor reads when an audio source cannot start or stops working
// (specs/006-sync-audio-visual/contracts/audio-client.md § Failure codes and messages, spec Story 5).
// `retry`: whether a "Try again" button can help.
//
// Revised 2026-12-13 (research R31): the studio streams to the server again, so the server's codes (unreachable,
// busy, refused, lost) are back. The microphone messages still offer no audio file, because the studio has none.

import { AUDIO_MESSAGES as MESSAGES } from "../core/wording.js";

/** The message for a failure code (an unknown code reads as "unreachable"). */
export function messageFor(code) {
  return MESSAGES[code] ?? MESSAGES.unreachable;
}

export const FAILURE_CODES = Object.keys(MESSAGES);
