// specs/006-sync-audio-visual/contracts/audio-client.md § Failure codes and messages (task T064; revised 2026-12-12,
// task T097): there is no server connection any more, so its codes are gone, and the studio offers no audio file.
import { expect, test } from "vitest";
import { messageFor, FAILURE_CODES } from "../../../studio/audio/messages.js";

test("every failure code has its own message, and Try again only where retrying can help", () => {
  expect([...FAILURE_CODES].sort()).toEqual(["mic-denied", "mic-insecure", "mic-missing", "too-short", "undecodable", "unsupported"]);
  const texts = FAILURE_CODES.map((c) => messageFor(c).text);
  expect(new Set(texts).size).toBe(texts.length);
  expect(FAILURE_CODES.filter((c) => messageFor(c).retry).sort()).toEqual(["mic-denied", "mic-missing"]);
});

test("the texts are the contract's, and the microphone texts do not offer an audio file", () => {
  expect(messageFor("unsupported").text).toBe("This browser can't capture audio from the page, so this visualization can't listen. The other visualizations still work.");
  expect(messageFor("mic-insecure").text).toBe("The microphone only works on the secure (https) address of this site.");
  expect(messageFor("mic-denied").text).toBe("Microphone access was blocked. Allow it in the browser's site settings.");
  expect(messageFor("mic-missing").text).toBe("No microphone was found.");
  expect(messageFor("too-short").text).toBe("This file is too short to analyse.");
  for (const code of ["mic-insecure", "mic-denied", "mic-missing"]) expect(messageFor(code).text).not.toMatch(/audio file/);
});

test("the server's codes are gone, and an unknown code reads as unsupported", () => {
  for (const code of ["unreachable", "busy", "refused", "lost", "???"]) expect(messageFor(code)).toBe(messageFor("unsupported"));
});
