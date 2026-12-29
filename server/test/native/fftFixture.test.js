// The browser parity fixture against the fft program (specs/006-sync-audio-visual/contracts/fft-program.md § The
// browser parity fixture; research R24; task T102). The studio's browser analysis is tested against the committed
// fixture (web-client/src/__tests__/fixtures/fftc-parity.f32); this test proves the fixture still is fft.c's
// output, so a change to fft.c cannot silently break parity.
// Node built-ins only (plus the generator, a plain module with no imports): deploy-fft.yml runs this file without
// `npm ci`. Skipped when the program is missing, unless REQUIRE_NATIVE=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fftBin, nativeSkip, toBuffer, REPO_ROOT } from "../helpers/audio.js";
import { paritySignal } from "../../../web-client/src/studio/audio/analysis/testSignal.js";

const skip = nativeSkip();
const FIXTURES = path.join(REPO_ROOT, "web-client", "src", "__tests__", "fixtures");
const BINS = 513; // fft.c with no arguments: 1024 and 512, which the browser engine reproduces

function runFft(input) {
  return new Promise((resolve, reject) => {
    const child = spawn(fftBin(), [], { stdio: ["pipe", "pipe", "inherit"] });
    const out = [];
    child.stdout.on("data", (c) => out.push(c));
    child.on("error", reject);
    child.on("close", (code) => resolve({ out: Buffer.concat(out), code }));
    child.stdin.end(input);
  });
}

test("the committed fixture is intact: its SHA-256 is the sidecar's, 86 frames × 513 float32", () => {
  const bytes = readFileSync(path.join(FIXTURES, "fftc-parity.f32"));
  const sidecar = JSON.parse(readFileSync(path.join(FIXTURES, "fftc-parity.json"), "utf8"));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sidecar.sha256);
  assert.equal(bytes.length, 86 * BINS * 4);
  assert.equal(sidecar.frames, 86);
  assert.equal(sidecar.bins, BINS);
});

test("fft.c's output for paritySignal() is the committed fixture (last-bit differences allowed)", { skip }, async () => {
  const { out, code } = await runFft(toBuffer(paritySignal()));
  assert.equal(code, 0);
  const committed = readFileSync(path.join(FIXTURES, "fftc-parity.f32"));
  assert.equal(out.length, committed.length, "same number of frames");
  // FFTW may pick different SIMD code on another CPU, so allow last-bit differences: 1e-4 + 1e-6·|value|.
  let worst = 0;
  for (let i = 0; i < out.length; i += 4) {
    const a = out.readFloatLE(i);
    const b = committed.readFloatLE(i);
    const excess = Math.abs(a - b) - (1e-4 + 1e-6 * Math.abs(b));
    if (excess > worst) worst = excess;
    assert.ok(excess <= 0, `frame ${Math.floor(i / 4 / BINS)}, bin ${(i / 4) % BINS}: ${a} against ${b}`);
  }
  assert.equal(worst, 0);
});
