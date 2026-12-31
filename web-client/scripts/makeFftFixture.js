#!/usr/bin/env node
// Regenerates the parity fixture from the real fft program (specs/006-sync-audio-visual/contracts/
// fft-program.md § The browser parity fixture; research R24; task T105).
//
//   cc -O2 -Wall -Wextra -o fft fft.c -lfftw3f -lm                (at the repository root; needs libfftw3-dev)
//   node web-client/scripts/makeFftFixture.js [--fft <path>]      (default: <repo>/fft)
//
// Pipes paritySignal() through fft.c's binary and writes web-client/src/__tests__/fixtures/fftc-parity.f32
// (86 frames × 513 float32, little-endian) and fftc-parity.json (frame count, SHA-256, and fft.c's SHA-256).
// Run it only when fft.c changes on purpose, and commit both files with that change.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { paritySignal, PARITY_SAMPLES } from "../src/studio/audio/analysis/testSignal.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const flag = process.argv.indexOf("--fft");
const fftBin = flag > 0 ? path.resolve(process.argv[flag + 1]) : path.join(repo, "fft");
const outDir = path.join(repo, "web-client", "src", "__tests__", "fixtures");
const BINS = 513; // fft.c with no arguments: 1024 and 512, which the browser engine reproduces
const FRAMES = Math.floor(PARITY_SAMPLES / 512);

const signal = paritySignal();
const input = Buffer.alloc(signal.length * 4);
for (let i = 0; i < signal.length; i++) input.writeFloatLE(signal[i], i * 4);

const output = await new Promise((resolve, reject) => {
  const child = spawn(fftBin, [], { stdio: ["pipe", "pipe", "inherit"] });
  const chunks = [];
  child.stdout.on("data", (c) => chunks.push(c));
  child.on("error", reject);
  child.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`fft exited with ${code}`))));
  child.stdin.end(input);
});

if (output.length !== FRAMES * BINS * 4) throw new Error(`expected ${FRAMES * BINS * 4} bytes from fft, got ${output.length}`);
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, "fftc-parity.f32"), output);
const sidecar = {
  frames: FRAMES,
  bins: BINS,
  sha256: createHash("sha256").update(output).digest("hex"),
  signal: "paritySignal@1",
  fftC: createHash("sha256").update(readFileSync(path.join(repo, "fft.c"))).digest("hex"),
};
writeFileSync(path.join(outDir, "fftc-parity.json"), JSON.stringify(sidecar, null, 2) + "\n");
console.log(`wrote ${FRAMES} frames (${output.length} bytes) from ${fftBin}`);
console.log(JSON.stringify(sidecar, null, 2));
