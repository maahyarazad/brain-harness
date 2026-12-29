// Settings for the /fft audio analysis route (specs/006-sync-audio-visual/data-model.md §1.1).
// Node built-ins only: .github/workflows/deploy-fft.yml imports this file from a test without `npm ci`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as serverConfig } from "../config.js";

const here = path.dirname(fileURLToPath(import.meta.url));

// These must equal N and HOP in /fft.c (the user's FFTW program, used unchanged). They are not settings:
// a different value would mis-frame every spectrum. test/native/fftProgram.test.js checks them against
// the program's real output.
export const FFT_SIZE = 1024;
export const HOP_SIZE = 512;
export const BINS = FFT_SIZE / 2 + 1; // 513
export const FRAME_BYTES = BINS * 4; // 2052

/** Largest message a client may send (the studio sends 2 KiB; encoded clients about 4 KB). */
export const MAX_PAYLOAD = 65536;
/** Above this many bytes waiting for a slow client (about 1.5 s of spectra), spectra are skipped. */
export const MAX_BUFFERED_BYTES = 262144;
/** After SIGTERM, a child still alive this much later gets SIGKILL. */
export const KILL_GRACE_MS = 1000;

/** The locally built program: `npm run build:fft` compiles <repo>/fft.c to <repo>/fft. */
export const DEFAULT_FFT_BIN = path.resolve(here, "../../../fft");

function intSetting(env, name, fallback, min, max) {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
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
    fftArgs: [],
    ffmpegBin: env.FFMPEG_BIN || "ffmpeg",
    ffmpegPreArgs: [],
    sampleRate: intSetting(env, "SAMPLE_RATE", 44100, 8000, 192000),
    maxConnections: intSetting(env, "MAX_CONNECTIONS", 16, 1, 1000),
    idleTimeoutMs: intSetting(env, "IDLE_TIMEOUT_MS", 60000, 1000, 24 * 3600 * 1000),
    allowedOrigins: [...corsOrigins],
    fftSize: FFT_SIZE,
    hopSize: HOP_SIZE,
    bins: BINS,
    frameBytes: FRAME_BYTES,
    maxPayload: MAX_PAYLOAD,
    maxBufferedBytes: MAX_BUFFERED_BYTES,
    killGraceMs: KILL_GRACE_MS,
  };
}

/** The ffmpeg arguments for ?format=encoded (from the server task): any container/codec in, raw mono float32 out. */
export function ffmpegArgs(sampleRate) {
  return [
    "-loglevel", "error",
    "-fflags", "nobuffer",
    "-i", "pipe:0",
    "-f", "f32le",
    "-ac", "1",
    "-ar", String(sampleRate),
    "-flush_packets", "1",
    "pipe:1",
  ];
}
