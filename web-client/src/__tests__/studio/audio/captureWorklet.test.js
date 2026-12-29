// The capture worklet, run outside an AudioWorkletGlobalScope with its globals faked
// (specs/006-sync-audio-visual/contracts/audio-client.md; analysis finding C2).
import { beforeAll, describe, expect, test } from "vitest";

let Processor;
beforeAll(async () => {
  globalThis.AudioWorkletProcessor = class {
    constructor() {
      this.port = { sent: [], postMessage(msg, transfer) { this.sent.push({ msg, transfer }); } };
    }
  };
  globalThis.registerProcessor = (name, cls) => {
    expect(name).toBe("sva-capture");
    Processor = cls;
  };
  globalThis.currentFrame = 0;
  await import("../../../studio/audio/capture.worklet.js");
});

/** Runs one render quantum of 128 frames with the given channels. */
function quantum(p, channels) {
  return p.process([channels]);
}

describe("sva-capture", () => {
  test("mixes to mono and posts 512-frame batches with the frame of their first sample", () => {
    const p = new Processor();
    for (let q = 0; q < 5; q++) {
      globalThis.currentFrame = 1000 + q * 128;
      const left = Float32Array.from({ length: 128 }, (_, i) => q * 128 + i);
      const right = Float32Array.from({ length: 128 }, () => 0);
      expect(quantum(p, [left, right])).toBe(true);
    }
    expect(p.port.sent).toHaveLength(1);
    const { msg, transfer } = p.port.sent[0];
    expect(msg.startFrame).toBe(1000);
    expect(msg.samples).toHaveLength(512);
    expect(msg.samples[0]).toBe(0);
    expect(msg.samples[511]).toBe(511 / 2);
    expect(transfer).toEqual([msg.samples.buffer]);
  });

  test("the next batch starts where the last one ended", () => {
    const p = new Processor();
    for (let q = 0; q < 8; q++) {
      globalThis.currentFrame = q * 128;
      quantum(p, [new Float32Array(128).fill(1)]);
    }
    expect(p.port.sent.map((s) => s.msg.startFrame)).toEqual([0, 512]);
    expect(p.port.sent[1].msg.samples.every((v) => v === 1)).toBe(true);
  });

  test("keeps running with no input connected", () => {
    const p = new Processor();
    expect(p.process([[]])).toBe(true);
    expect(p.process([])).toBe(true);
    expect(p.port.sent).toHaveLength(0);
  });
});
