// The fft program (fft.c at the repository root, used unchanged) against the server task's C checklist
// (specs/006-sync-audio-visual/contracts/fft-program.md § Tests of the program; task T022).
// Node built-ins only: .github/workflows/deploy-fft.yml runs this file without `npm ci`, as the gate
// before a new build is installed on the server. Skipped when the program is missing, unless REQUIRE_NATIVE=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fftBin, nativeSkip, sine, toBuffer, framesOf, peakBin, sleep, waitFor } from "../helpers/audio.js";
import { FFT_SIZE, HOP_SIZE, BINS, FRAME_BYTES } from "../../src/audio/config.js";

const skip = nativeSkip();
const FULL = (FFT_SIZE - 1) / 4; // raw magnitude of a full-scale sine at a bin centre (symmetric Hann): 255.75

/** Runs the program, feeding `chunks` (Buffers) with optional pauses; resolves with { out, code }. */
function run(chunks, { pauseEvery = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(fftBin(), [], { stdio: ["pipe", "pipe", "inherit"] });
    const out = [];
    child.stdout.on("data", (c) => out.push(c));
    child.on("error", reject);
    child.on("close", (code) => resolve({ out: Buffer.concat(out), code }));
    (async () => {
      let i = 0;
      for (const c of chunks) {
        if (!child.stdin.write(c)) await new Promise((r) => child.stdin.once("drain", r));
        if (pauseEvery && ++i % pauseEvery === 0) await sleep(1);
      }
      child.stdin.end();
    })().catch(reject);
  });
}

test("1 s of a 1 kHz full-scale sine: 86 frames of 2052 bytes, peak bin 23, raw magnitude ≈ (N−1)/4", { skip }, async () => {
  const { out, code } = await run([toBuffer(sine(1000, 1))]);
  assert.equal(code, 0);
  assert.equal(out.length, 86 * 2052);
  assert.equal(out.length % FRAME_BYTES, 0);
  const frames = framesOf(out, FRAME_BYTES);
  for (const f of frames.slice(2)) assert.equal(peakBin(f), 23);
  const peak = frames[5][23];
  assert.ok(peak > 0.85 * FULL && peak <= FULL + 0.5, `peak ${peak}`);
});

test("a sine at bin 23's exact centre reads 255.75 ± 0.5 (so N = 1024 and the window is the symmetric Hann)", { skip }, async () => {
  const { out } = await run([toBuffer(sine((23 * 44100) / FFT_SIZE, 0.5))]);
  const f = framesOf(out, FRAME_BYTES)[5];
  assert.ok(Math.abs(f[23] - FULL) < 0.5, `got ${f[23]}`);
});

test("silence gives (almost) nothing in every bin", { skip }, async () => {
  const { out } = await run([toBuffer(new Float32Array(44100))]);
  for (const f of framesOf(out, FRAME_BYTES)) for (const v of f) assert.ok(v < 1e-3);
});

test("input in 1-, 3-, 7- and 4096-byte writes with pauses gives the same output as one write", { skip }, async () => {
  const whole = toBuffer(sine(440, 1));
  const one = await run([whole]);
  const sizes = [1, 3, 7, 4096];
  const pieces = [];
  for (let off = 0, i = 0; off < whole.length; i++) {
    const n = sizes[i % sizes.length];
    pieces.push(whole.subarray(off, off + n));
    off += n;
  }
  const chunked = await run(pieces, { pauseEvery: 4 });
  assert.equal(chunked.code, 0);
  // Same frames, same values. Not byte for byte: fft.c plans with FFTW_MEASURE, which may pick a different
  // algorithm in each process, so the last bits of the floats can differ between two runs.
  assert.equal(chunked.out.length, one.out.length);
  const a = framesOf(one.out, FRAME_BYTES);
  const b = framesOf(chunked.out, FRAME_BYTES);
  for (let f = 0; f < a.length; f++) {
    const peak = Math.max(...a[f]);
    for (let k = 0; k < BINS; k++) assert.ok(Math.abs(a[f][k] - b[f][k]) <= 1e-4 * peak + 1e-4, `frame ${f}, bin ${k}: ${a[f][k]} vs ${b[f][k]}`);
  }
});

test("each frame is flushed at once: after 512 samples, one frame is readable with stdin still open", { skip }, async () => {
  const child = spawn(fftBin(), [], { stdio: ["pipe", "pipe", "inherit"] });
  let bytes = 0;
  child.stdout.on("data", (c) => (bytes += c.length));
  child.stdin.write(toBuffer(sine(1000, HOP_SIZE / 44100)));
  await waitFor(() => bytes >= FRAME_BYTES, 2000, "the first frame");
  await sleep(200);
  assert.equal(bytes, FRAME_BYTES);
  const exited = new Promise((r) => child.on("close", r));
  child.stdin.end();
  assert.equal(await exited, 0);
});

test("closing stdin ends the program with exit code 0, and a trailing partial chunk gives no frame", { skip }, async () => {
  const { out, code } = await run([toBuffer(new Float32Array(1000))]);
  assert.equal(code, 0);
  assert.equal(out.length, 1 * FRAME_BYTES);
});

test("n samples give floor(n / 512) frames", { skip }, async () => {
  for (const n of [511, 512, 1023, 1024, 5000]) {
    const { out } = await run([toBuffer(new Float32Array(n))]);
    assert.equal(out.length, Math.floor(n / HOP_SIZE) * FRAME_BYTES, `n = ${n}`);
  }
});

test("the server's constants match the program: FFT_SIZE 1024, HOP_SIZE 512, BINS 513, FRAME_BYTES 2052", { skip }, async () => {
  assert.deepEqual([FFT_SIZE, HOP_SIZE, BINS, FRAME_BYTES], [1024, 512, 513, 2052]);
  const { out } = await run([toBuffer(new Float32Array(HOP_SIZE * 7))]);
  assert.equal(out.length, 7 * FRAME_BYTES);
});
