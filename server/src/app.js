import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { config } from "./config.js";
import healthRoutes from "./routes/health.js";
import mcpRoutes from "./routes/mcp.js";
import apiRoutes from "./routes/api.js";
import siteRoutes from "./routes/site.js";
import fftRoutes from "./routes/fft.js";
import { loadAudioConfig } from "./audio/config.js";
import { toErrorEnvelope } from "./errors.js";

/**
 * Build the Fastify app without starting it (tests use app.inject() and app.injectWS()).
 * `audio` overrides the /fft settings (tests use it to run a stand-in for the fft program).
 */
export function buildApp({ logger = true, corsOrigins = config.corsOrigins, webRoot = config.webRoot, publicDir = config.publicDir, audio = {} } = {}) {
  const app = Fastify({ logger });
  const audioConfig = { ...loadAudioConfig(process.env, { corsOrigins }), ...audio };
  // The live /fft sessions, visible to tests as app.audio.
  const audioRegistry = { sessions: new Set(), active: 0 };
  app.decorate("audio", audioRegistry);

  // Registered before every route, as @fastify/websocket requires.
  app.register(websocket, { options: { maxPayload: audioConfig.maxPayload } });

  // Let the deployed playground call the API from another origin.
  // Same-origin setups (Vite proxy, nginx proxy) don't need this.
  if (corsOrigins.length > 0) {
    app.register(cors, { origin: corsOrigins });
  }

  app.register(healthRoutes);
  app.register(mcpRoutes);
  app.register(apiRoutes, { prefix: "/api" });
  app.register(fftRoutes, { audio: audioConfig, registry: audioRegistry }); // audio analysis (specs/006-sync-audio-visual)
  app.register(siteRoutes, { webRoot, publicDir }); // the website: client files, loading screen and pages

  // Every /api error leaves as { error: { code, message } }
  app.setErrorHandler((err, request, reply) => {
    const { statusCode, body } = toErrorEnvelope(err);
    if (statusCode >= 500) {
      request.log.error({ err, url: request.url }, "request failed");
    }
    reply.code(statusCode).send(body);
  });

  return app;
}
