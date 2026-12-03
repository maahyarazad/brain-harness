// GET /fft (WebSocket): live audio in, FFTW spectra out (specs/006-sync-audio-visual/contracts/fft-websocket.md).
// Admission is checked before any process starts; each admitted connection gets its own session.
import { accessSync, constants, statSync } from "node:fs";
import { createFftSession } from "../audio/fftSession.js";
import { isOriginAllowed } from "../audio/origin.js";

function isExecutableFile(p) {
  try {
    if (!statSync(p).isFile()) return false;
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {import("fastify").FastifyInstance} app
 * @param {{ audio: object, registry: { sessions: Set<object>, active: number } }} options
 */
export default async function fftRoutes(app, { audio, registry }) {
  if (audio.fftBin === process.execPath) {
    // tests run a stand-in script through node
  } else if (!isExecutableFile(audio.fftBin)) {
    app.log.warn(`FFT_BIN (${audio.fftBin}) is not an executable file: /fft connections will close with "analysis stopped". Build fft.c (npm run build:fft) or run the Deploy FFT workflow.`);
  }

  app.get("/fft", { websocket: true }, (socket, req) => {
    const url = new URL(req.url, "http://localhost");
    const format = url.searchParams.get("format") ?? "pcm";
    if (format !== "pcm" && format !== "encoded") {
      socket.close(1008, "bad format");
      return;
    }
    if (!isOriginAllowed({ origin: req.headers.origin, host: req.headers.host, allowed: audio.allowedOrigins })) {
      socket.close(1008, "origin not allowed");
      return;
    }
    if (registry.active >= audio.maxConnections) {
      socket.close(1013, "too many connections");
      return;
    }

    registry.active++;
    let session = null;
    let done = false;
    session = createFftSession({
      socket,
      format,
      config: audio,
      log: req.log,
      onCleanup: () => {
        done = true;
        registry.active--;
        if (session) registry.sessions.delete(session);
      },
    });
    if (!done) registry.sessions.add(session);
  });

  // Anything still open when the server stops (the WebSocket plugin closes the sockets too).
  app.addHook("onClose", async () => {
    for (const s of [...registry.sessions]) s.cleanup(1001, "server shutting down");
  });
}
