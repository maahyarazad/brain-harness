// Loads the /fft audio settings (specs/006-sync-audio-visual/data-model.md §1.1). The values themselves are in
// server/media.config.js; this file applies server/.env on top, checks them, and builds the ffmpeg command line.
// Node built-ins only: .github/workflows/deploy-fft.yml imports this file from a test without `npm ci`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as serverConfig } from "../config.js";
import { mediaConfig } from "../../media.config.js";

const { input, fft, ffmpeg, limits } = mediaConfig;
const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// The server passes these two to fft.c as arguments. The web client's timing needs hop = size / 2.
if (!Number.isInteger(Math.log2(fft.size)) || fft.size < 64 || fft.size > 65536 || fft.hop !== fft.size / 2) {
  throw new Error(`media.config.js: fft.size must be a power of two from 64 to 65536, and fft.hop half of it (got ${fft.size} and ${fft.hop})`);
}
export const FFT_SIZE = fft.size;
export const HOP_SIZE = fft.hop;
export const BINS = FFT_SIZE / 2 + 1; // 257
export const FRAME_BYTES = BINS * input.bytesPerSample; // 1028

/** The locally built program: `npm run build:fft` compiles <repo>/fft.c to <repo>/fft. */
export const DEFAULT_FFT_BIN = path.resolve(serverDir, fft.program);

function intSetting(env, name, fallback, min, max) {
  const raw = env[name] || fallback; // empty counts as not set; the default is checked too
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max} (got "${raw}")`);
  }
  return n;
}

/** Reads the audio settings from the environment. Invalid values throw, so the server does not start half-configured. */
export function loadAudioConfig(env = process.env, { corsOrigins = serverConfig.corsOrigins } = {}) {
  return {
    fftBin: env.FFT_BIN || DEFAULT_FFT_BIN,
    fftArgs: [String(FFT_SIZE), String(HOP_SIZE)],
    ffmpegBin: env.FFMPEG_BIN || ffmpeg.program,
    ffmpegPreArgs: [],
    sampleRate: intSetting(env, "SAMPLE_RATE", input.sampleRate, 8000, 192000),
    maxConnections: intSetting(env, "MAX_CONNECTIONS", limits.maxConnections, 1, 1000),
    idleTimeoutMs: intSetting(env, "IDLE_TIMEOUT_MS", limits.idleTimeoutMs, 1000, 24 * 3600 * 1000),
    allowedOrigins: [...corsOrigins],
    fftSize: FFT_SIZE,
    hopSize: HOP_SIZE,
    bins: BINS,
    frameBytes: FRAME_BYTES,
    bytesPerSample: input.bytesPerSample,
    window: fft.window,
    magnitude: fft.magnitude,
    maxPayload: limits.maxMessageBytes,
    maxBufferedBytes: limits.maxBufferedBytes,
    killGraceMs: limits.killGraceMs,
  };
}

/** The ffmpeg arguments for ?format=encoded (from the server task): any container/codec in, raw mono float32 out. */
export function ffmpegArgs(sampleRate) {
  return [
    "-loglevel", ffmpeg.logLevel,
    ...ffmpeg.inputFlags,
    "-i", "pipe:0",
    "-f", input.sampleFormat,
    "-ac", String(input.channels),
    "-ar", String(sampleRate),
    ...ffmpeg.outputFlags,
    "pipe:1",
  ];
}
