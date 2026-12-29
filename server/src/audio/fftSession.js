// One /fft connection: its processes, the audio going in, the spectra coming out, and one cleanup
// (specs/006-sync-audio-visual/contracts/fft-websocket.md, research R4 and R5). This is the server
// task's reference sketch, split so each part can be tested.
//
//   client ──binary audio──▶ [ffmpeg] ──▶ fft (fft.c) ──spectra──▶ re-framed ──▶ client
//
// Low latency over completeness: input the analysis cannot take is dropped (and reported), never queued
// without bound; spectra a slow client cannot take are skipped (and reported).
import { spawn } from "node:child_process";
import { createReframer } from "./reframer.js";
import { ffmpegArgs } from "./config.js";

const OPEN = 1;
const noopLog = { error() {}, warn() {}, info() {} };

/** A WebSocket message as a Buffer (ws gives a Buffer, or an array of fragments, or an ArrayBuffer). */
function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
}

/**
 * @param {object} o
 * @param {import("ws").WebSocket} o.socket
 * @param {"pcm"|"encoded"} o.format
 * @param {object} o.config the route's audio config (see config.js)
 * @param {object} [o.log]
 * @param {() => void} [o.onCleanup] called exactly once
 */
export function createFftSession({ socket, format, config, log = noopLog, onCleanup = () => {} }) {
  const { fftBin, fftArgs = [], ffmpegBin, ffmpegPreArgs = [], sampleRate, fftSize, hopSize, bins, frameBytes, bytesPerSample, window, magnitude, maxBufferedBytes, idleTimeoutMs, killGraceMs } = config;
  const children = [];
  let cleaned = false;
  let idleTimer = null;
  let skippedFrames = 0;
  let droppedInputBytes = 0;
  let framesSent = 0;

  const sendText = (obj) => {
    if (socket.readyState === OPEN) socket.send(JSON.stringify(obj));
  };

  function spawnChild(command, args) {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"] });
    children.push(child);
    // A child that dies makes the next write or read fail with EPIPE: never let that throw.
    child.stdin.on("error", () => {});
    child.stdout.on("error", () => {});
    child.on("error", (err) => {
      log.error({ err, command }, "audio analysis process failed");
      cleanup(1011, "analysis stopped");
    });
    child.on("exit", () => {
      if (!cleaned) cleanup(1011, "analysis stopped");
    });
    return child;
  }

  function resetIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => cleanup(1000, "idle"), idleTimeoutMs);
    idleTimer.unref?.();
  }

  function cleanup(code = 1000, reason = "") {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(idleTimer);
    for (const child of children) {
      try {
        child.stdin.end();
      } catch {
        /* already closed */
      }
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill("SIGTERM");
        } catch {
          /* already gone */
        }
        const t = setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) {
            try {
              child.kill("SIGKILL");
            } catch {
              /* already gone */
            }
          }
        }, killGraceMs);
        t.unref?.();
      }
    }
    if (socket.readyState === 0 || socket.readyState === OPEN) {
      try {
        socket.close(code, reason);
      } catch {
        /* already closing */
      }
    }
    onCleanup();
  }

  // The handshake comes first, before any process output can.
  sendText({ type: "config", sampleRate, fftSize, hopSize, bins, frameBytes, format, window, magnitude });

  let fft;
  let sink;
  try {
    fft = spawnChild(fftBin, fftArgs);
    sink = fft.stdin;
    if (format === "encoded") {
      const ffmpeg = spawnChild(ffmpegBin, [...ffmpegPreArgs, ...ffmpegArgs(sampleRate)]);
      ffmpeg.stdout.pipe(fft.stdin);
      sink = ffmpeg.stdin;
    }
  } catch (err) {
    log.error({ err }, "could not start the audio analysis");
    cleanup(1011, "analysis stopped");
    return { cleanup, children, stats: () => ({ framesSent, droppedInputBytes }) };
  }

  // Spectra → client, re-framed; skip (and later report) while a slow client has too much waiting.
  const reframer = createReframer(frameBytes, (frame) => {
    if (cleaned || socket.readyState !== OPEN) return;
    if (socket.bufferedAmount > maxBufferedBytes) {
      skippedFrames++;
      return;
    }
    if (skippedFrames) {
      sendText({ type: "drop", where: "output", frames: skippedFrames });
      skippedFrames = 0;
    }
    socket.send(frame, { binary: true });
    framesSent++;
  });
  fft.stdout.on("data", (chunk) => reframer.push(chunk));

  // Client audio → sink; drop rather than queue when the sink is backed up.
  socket.on("message", (data, isBinary) => {
    if (cleaned || !isBinary) return; // text is reserved for control messages
    resetIdle();
    const buf = toBuffer(data);
    if (format === "pcm" && buf.length % bytesPerSample !== 0) {
      cleanup(1007, "pcm length");
      return;
    }
    if (sink.writableNeedDrain || sink.destroyed || !sink.writable) {
      droppedInputBytes += buf.length;
      sendText({ type: "drop", where: "input", bytes: buf.length });
      return;
    }
    sink.write(buf);
  });
  socket.on("close", () => cleanup());
  socket.on("error", () => cleanup(1011, "socket error"));
  resetIdle();

  return {
    cleanup,
    children,
    stats: () => ({ framesSent, droppedInputBytes, skippedFrames }),
  };
}
