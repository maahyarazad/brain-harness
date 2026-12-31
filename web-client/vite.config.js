import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import { openGraph } from "./build/openGraph.js";
import { bootAssets } from "./build/bootAssets.js";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// The dev server forwards API calls to the Brain Harness server, so the
// browser only ever talks to one origin (no CORS, and no API key in the page).
const SERVER = "http://127.0.0.1:3000";

const THUMBS_DIR = fileURLToPath(new URL("./public/thumbs/", import.meta.url));
const CATALOG_FILE = fileURLToPath(new URL("./src/studio/catalog.js", import.meta.url));
const MAX_THUMB_BYTES = 200 * 1024;

/**
 * Development only: lets the /studio/__thumbnails page save the catalog pictures
 * (PUT /__thumbs/<id>.webp → public/thumbs/<id>.webp). Not part of builds.
 */
function thumbnailWriter() {
  return {
    name: "studio-thumbnail-writer",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__thumbs/", (req, res) => {
        const reply = (code, msg = "") => {
          res.statusCode = code;
          res.end(msg);
        };
        if (req.method !== "PUT") return reply(405, "Use PUT.");
        const m = /^\/([a-z0-9-]+)\.webp$/.exec(req.url ?? "");
        // Read the ids each time, so a new catalog entry works without a restart.
        const ids = new Set([...readFileSync(CATALOG_FILE, "utf8").matchAll(/\be\("([a-z0-9-]+)"/g)].map((x) => x[1]));
        if (!m || !ids.has(m[1])) return reply(400, "Unknown visualization id.");
        const chunks = [];
        let size = 0;
        req.on("data", (c) => {
          size += c.length;
          if (size > MAX_THUMB_BYTES) {
            reply(413, "Too large.");
            req.destroy();
          } else chunks.push(c);
        });
        req.on("end", async () => {
          if (size > MAX_THUMB_BYTES) return;
          const body = Buffer.concat(chunks);
          if (body.toString("latin1", 0, 4) !== "RIFF" || body.toString("latin1", 8, 12) !== "WEBP") {
            return reply(400, "Not a WebP image.");
          }
          try {
            await mkdir(THUMBS_DIR, { recursive: true });
            await writeFile(`${THUMBS_DIR}${m[1]}.webp`, body);
            reply(204);
          } catch (err) {
            reply(500, String(err.message ?? err));
          }
        });
      });
    },
  };
}

/**
 * Development only: /downloads/ is the folder that app/release.mjs makes for the server, so the section "Get the app"
 * can be looked at before anything is copied there. On the server nginx sends these files (deploy/nginx-brain-harness.conf).
 */
function packagesFolder() {
  return {
    name: "studio-packages-folder",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/downloads/", (req, res) => {
        const name = /^\/([0-9A-Za-z.-]+)$/.exec((req.url ?? "").split("?")[0])?.[1];
        const file = name && fileURLToPath(new URL(`../app/packages/website/${name}`, import.meta.url));
        const found = file && statSync(file, { throwIfNoEntry: false });
        if (!found?.isFile()) {
          res.statusCode = 404;
          return res.end("Not found");
        }
        res.setHeader("Content-Type", name.endsWith(".json") ? "application/json" : "application/octet-stream");
        res.setHeader("Content-Length", found.size);
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), thumbnailWriter(), packagesFolder(), bootAssets(), openGraph()],
  build: {
    // The audio capture worklet (src/studio/audio/capture.worklet.js) must stay a real file: audioWorklet.addModule()
    // is not reliable with the data: URL Vite would otherwise inline a small file as.
    assetsInlineLimit: (file) => (file.endsWith(".worklet.js") ? false : undefined),
  },
  server: {
    proxy: {
      "/api": SERVER,
      "/health": SERVER,
      // The audio analysis WebSocket (specs/006-sync-audio-visual/contracts/fft-websocket.md)
      "/fft": { target: SERVER.replace(/^http/, "ws"), ws: true },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/__tests__/setup.js",
    // The GPU tests run in a real browser (`npm run test:gpu`, vitest.gpu.config.js).
    exclude: [...configDefaults.exclude, "**/*.gpu.test.js"],
    // The suite is CPU-bound (kernels run on the main thread under jsdom) and its
    // files run in parallel, so allow more than the 5 s default per test.
    testTimeout: 15000,
  },
});
