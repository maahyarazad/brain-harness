// The output skip path of one session, with a hand-held socket (specs/006-sync-audio-visual/contracts/fft-websocket.md
// § drop; task T025, in its own file so it can be worked on alongside fft.protocol.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFftSession } from "../src/audio/fftSession.js";
import { loadAudioConfig, HOP_SIZE } from "../src/audio/config.js";
import { waitFor, isAlive } from "./helpers/audio.js";

const here = path.dirname(fileURLToPath(import.meta.url));

function fakeSocket() {
  const handlers = {};
  return {
    readyState: 1,
    bufferedAmount: 0,
    sent: [],
    closedWith: null,
    send(data) {
      this.sent.push(typeof data === "string" ? JSON.parse(data) : Buffer.from(data));
    },
    close(code, reason) {
      this.closedWith = { code, reason };
      this.readyState = 3;
    },
    on(event, fn) {
      handlers[event] = fn;
    },
    emit(event, ...args) {
      handlers[event]?.(...args);
    },
  };
}

test("spectra a slow client cannot take are skipped, then reported once just before the next one sent", async () => {
  const socket = fakeSocket();
  socket.bufferedAmount = 300000; // over the limit
  let cleaned = 0;
  const session = createFftSession({
    socket,
    format: "pcm",
    config: { ...loadAudioConfig({}, { corsOrigins: [] }), fftBin: process.execPath, fftArgs: [path.join(here, "helpers/fakeFft.js"), "--burst=5"] },
    onCleanup: () => cleaned++,
  });
  await waitFor(() => session.stats().skippedFrames === 5, 3000, "5 skipped frames");
  assert.equal(socket.sent.filter(Buffer.isBuffer).length, 0);

  socket.bufferedAmount = 0;
  socket.emit("message", Buffer.alloc(HOP_SIZE * 4), true);
  await waitFor(() => socket.sent.filter(Buffer.isBuffer).length === 1, 3000, "the next spectrum");
  const kinds = socket.sent.map((m) => (Buffer.isBuffer(m) ? "binary" : m.type));
  assert.deepEqual(kinds, ["config", "drop", "binary"]);
  assert.deepEqual(socket.sent[1], { type: "drop", where: "output", frames: 5 });

  const pids = session.children.map((c) => c.pid);
  session.cleanup();
  session.cleanup();
  assert.equal(cleaned, 1);
  await waitFor(() => pids.every((p) => !isAlive(p)), 1500, "the child to exit");
});
