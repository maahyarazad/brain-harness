// Reads the committed parity fixture: fft.c's own output for paritySignal()
// (specs/006-sync-audio-visual/contracts/audio-analysis.md § testSignal.js and the parity fixture).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const PARITY_BINS = 513;
// As the other tests that read files do (jsdom's URL is not Node's, so convert to a path first).
const FIXTURE = fileURLToPath(new URL("../fixtures/fftc-parity.f32", import.meta.url));
const SIDECAR = fileURLToPath(new URL("../fixtures/fftc-parity.json", import.meta.url));

/** The per-bin parity bound on the raw scale (a full-scale sine reads 255.75): 1e-3 + 1e-4·|reference|. */
export const withinParity = (value, reference) => Math.abs(value - reference) <= 1e-3 + 1e-4 * Math.abs(reference);

/** { frames: Float32Array(513)[], sidecar, sha256 } */
export function readParityFixture() {
  const bytes = readFileSync(FIXTURE);
  const sidecar = JSON.parse(readFileSync(SIDECAR, "utf8"));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // Copy into an aligned buffer: a Buffer from the pool may start at any byte offset. The file is little-endian,
  // as every host the tests run on.
  const floats = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const frames = [];
  for (let f = 0; f < floats.length / PARITY_BINS; f++) frames.push(floats.subarray(f * PARITY_BINS, (f + 1) * PARITY_BINS));
  return { frames, sidecar, sha256, byteLength: bytes.byteLength };
}
