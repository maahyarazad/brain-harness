// specs/006-sync-audio-visual/contracts/audio-client.md § Failure codes and messages (task T064; revised 2026-12-13,
// task T163): the studio streams to the server again, so the server's codes are back. The studio still offers no
// audio file, so the microphone texts do not mention one.
import { expect, test } from "vitest";
import { messageFor, FAILURE_CODES } from "../../../studio/audio/messages.js";

test("every failure code has its own message, and Try again only where retrying can help", () => {
  expect([...FAILURE_CODES].sort()).toEqual(["busy", "lost", "mic-denied", "mic-insecure", "mic-missing", "refused", "too-short", "undecodable", "unreachable", "unsupported"]);
  const texts = FAILURE_CODES.map((c) => messageFor(c).text);
  expect(new Set(texts).size).toBe(texts.length);
  expect(FAILURE_CODES.filter((c) => messageFor(c).retry).sort()).toEqual(["busy", "lost", "mic-denied", "mic-missing", "unreachable"]);
});

test("the texts are the contract's, and the microphone texts do not offer an audio file", () => {
  expect(messageFor("unreachable").text).toBe("The audio analysis server isn't available right now.");
  expect(messageFor("busy").text).toBe("The audio analysis server is busy. Try again in a minute.");
  expect(messageFor("refused").text).toBe("The audio analysis server refused this page.");
  expect(messageFor("lost").text).toBe("The connection to the audio analysis server was lost.");
  expect(messageFor("unsupported").text).toBe("This browser can't capture audio from the page, so this visualization can't listen. The other visualizations still work.");
  expect(messageFor("mic-insecure").text).toBe("The microphone only works on the secure (https) address of this site.");
  expect(messageFor("mic-denied").text).toBe("Microphone access was blocked. Allow it in the browser's site settings.");
  expect(messageFor("mic-missing").text).toBe("No microphone was found.");
  expect(messageFor("too-short").text).toBe("This file is too short to analyse.");
  for (const code of ["mic-insecure", "mic-denied", "mic-missing"]) expect(messageFor(code).text).not.toMatch(/audio file/);
});

test("an unknown code reads as unreachable: what can go wrong that the page cannot name is the connection", () => {
  expect(messageFor("???")).toBe(messageFor("unreachable"));
});
