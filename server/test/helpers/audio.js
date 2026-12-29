// Test helpers for the audio analysis route and the fft program (specs/006-sync-audio-visual).
// Node built-ins only: .github/workflows/deploy-fft.yml runs test/native/fftProgram.test.js without `npm ci`.
import { execFileSync, spawnSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mediaConfig } from "../../media.config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, "../../..");

export const SAMPLE_RATE = mediaConfig.input.sampleRate;

/** A sine wave as float32 samples. */
export function sine(freqHz, seconds, sampleRate = SAMPLE_RATE, amplitude = 1) {
  const n = Math.round(seconds * sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  return out;
}

/** Short full-scale clicks (5 ms of a 2 kHz burst) every `everySeconds`. */
export function clickTrack(seconds, everySeconds = 0.5, sampleRate = SAMPLE_RATE) {
  const n = Math.round(seconds * sampleRate);
  const out = new Float32Array(n);
  const period = Math.round(everySeconds * sampleRate);
  const len = Math.round(0.005 * sampleRate);
  for (let start = 0; start < n; start += period) {
    for (let i = 0; i < len && start + i < n; i++) out[start + i] = Math.sin((2 * Math.PI * 2000 * i) / sampleRate);
  }
  return out;
}

/** Float32 samples as little-endian bytes. */
export function toBuffer(samples) {
  const buf = Buffer.alloc(samples.length * 4);
  for (let i = 0; i < samples.length; i++) buf.writeFloatLE(samples[i], i * 4);
  return buf;
}

/** Splits program output into frames of `frameBytes`, each as a Float32Array. */
export function framesOf(buffer, frameBytes) {
  const frames = [];
  for (let off = 0; off + frameBytes <= buffer.length; off += frameBytes) {
    const f = new Float32Array(frameBytes / 4);
    for (let i = 0; i < f.length; i++) f[i] = buffer.readFloatLE(off + i * 4);
    frames.push(f);
  }
  return frames;
}

/** Index of the largest value. */
export function peakBin(frame) {
  let best = 0;
  for (let i = 1; i < frame.length; i++) if (frame[i] > frame[best]) best = i;
  return best;
}

/** The fft program the tests use: FFT_BIN, or the locally built <repo>/fft. */
export function fftBin() {
  return process.env.FFT_BIN || path.join(REPO_ROOT, "fft");
}

function isExecutableFile(p) {
  try {
    if (!statSync(p).isFile()) return false;
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function hasFfmpeg() {
  const r = spawnSync(process.env.FFMPEG_BIN || "ffmpeg", ["-version"], { stdio: "ignore" });
  return r.status === 0;
}

/**
 * Why a native test cannot run here, or false when it can. With REQUIRE_NATIVE=1 (CI and the
 * Deploy FFT workflow) a missing tool is an error instead of a skip.
 */
export function nativeSkip({ needFfmpeg = false } = {}) {
  let reason = null;
  if (!isExecutableFile(fftBin())) reason = `fft program not found at ${fftBin()} (run npm run build:fft, or set FFT_BIN)`;
  else if (needFfmpeg && !hasFfmpeg()) reason = "ffmpeg is not installed";
  if (!reason) return false;
  if (process.env.REQUIRE_NATIVE === "1") throw new Error(`REQUIRE_NATIVE=1 but ${reason}`);
  return reason;
}

/** How many running processes match `pattern` (pgrep -f), excluding pgrep itself. */
export function pgrepCount(pattern) {
  try {
    const out = execFileSync("pgrep", ["-f", pattern], { encoding: "utf8" });
    return out.split("\n").filter(Boolean).length;
  } catch {
    return 0; // pgrep exits 1 when nothing matches
  }
}

/** Is the process with this pid still alive? */
export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Waits until `check()` is true, polling every 20 ms, or rejects after `timeoutMs`. */
export async function waitFor(check, timeoutMs = 2000, what = "condition") {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`timed out waiting for ${what}`);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
