#!/usr/bin/env node
// Records what the web client's resampler makes of the test signal, so its C# port (audio/StreamingResampler.cs) can
// be compared with it. Run it only when resampler.js changes on purpose, and commit the files with that change:
//
//   node web-client/scripts/makeResamplerFixture.js
//
// Writes tests/Audio.Tests/Recorded/resampler-48000.f32, resampler-44100.f32 (float32, little-endian) and
// resampler.json (block sizes, sample counts, SHA-256).
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createResampler } from "../src/studio/audio/resampler.js";
import { paritySignal } from "../src/studio/audio/analysis/testSignal.js";

export const TO_RATE = 22050;
export const FROM_RATES = [48000, 44100];
export const BLOCKS = [1, 7, 128, 1000];
/** The files hold the result for the browser's own block size. The others differ from it by rounding only. */
export const RECORDED_BLOCK = 128;
export const TOLERANCE = 1e-6;

/** The test signal, taken as sound at `fromRate` and pushed in blocks of `block` samples, as one Float32Array. */
export function resampleSignal(fromRate, block) {
  const signal = paritySignal();
  const resampler = createResampler({ fromRate, toRate: TO_RATE });
  const pieces = [];
  for (let i = 0; i < signal.length; i += block) pieces.push(resampler.push(signal.subarray(i, i + block)));
  const out = new Float32Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}

/** Float32 samples as little-endian bytes. */
export function toBytes(samples) {
  const bytes = Buffer.alloc(samples.length * 4);
  samples.forEach((v, i) => bytes.writeFloatLE(v, i * 4));
  return bytes;
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../tests/Audio.Tests/Recorded");
  mkdirSync(outDir, { recursive: true });
  const recordings = {};
  for (const fromRate of FROM_RATES) {
    const recorded = resampleSignal(fromRate, RECORDED_BLOCK);
    for (const block of BLOCKS) {
      const other = resampleSignal(fromRate, block);
      if (other.length !== recorded.length || other.some((v, i) => Math.abs(v - recorded[i]) > TOLERANCE)) throw new Error(`${fromRate} Hz: blocks of ${block} give another result`);
    }
    const bytes = toBytes(recorded);
    const file = `resampler-${fromRate}.f32`;
    writeFileSync(path.join(outDir, file), bytes);
    recordings[file] = { fromRate, toRate: TO_RATE, samples: recorded.length, sha256: sha256(bytes) };
  }
  writeFileSync(path.join(outDir, "resampler.json"), JSON.stringify({ signal: "paritySignal@1", blocks: BLOCKS, recordedBlock: RECORDED_BLOCK, tolerance: TOLERANCE, recordings }, null, 2) + "\n");
  console.log(JSON.stringify(recordings, null, 2));
}
