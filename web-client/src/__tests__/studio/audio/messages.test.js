// specs/006-sync-audio-visual/contracts/audio-client.md § Failure codes and messages (task T064)
import { expect, test } from "vitest";
import { messageFor, FAILURE_CODES } from "../../../studio/audio/messages.js";

test("every failure code has its own message, and Try again only where retrying can help", () => {
  expect(FAILURE_CODES.sort()).toEqual(["busy", "lost", "mic-denied", "mic-insecure", "mic-missing", "refused", "too-short", "undecodable", "unreachable", "unsupported"]);
  const texts = FAILURE_CODES.map((c) => messageFor(c).text);
  expect(new Set(texts).size).toBe(texts.length);
  const retryable = FAILURE_CODES.filter((c) => messageFor(c).retry).sort();
  expect(retryable).toEqual(["busy", "lost", "mic-denied", "mic-missing", "unreachable"]);
});

test("the texts are the contract's", () => {
  expect(messageFor("unreachable").text).toBe("The audio analysis server isn't available right now.");
  expect(messageFor("busy").text).toBe("The audio analysis server is busy. Try again in a minute.");
  expect(messageFor("lost").text).toBe("The connection to the audio analysis server was lost.");
  expect(messageFor("too-short").text).toBe("This file is too short to analyse.");
  expect(messageFor("mic-insecure").text).toMatch(/secure \(https\)/);
});

test("an unknown code reads as unreachable", () => {
  expect(messageFor("???")).toBe(messageFor("unreachable"));
});
