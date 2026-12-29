// The /fft WebSocket protocol with a stand-in for the fft program (test/helpers/fakeFft.js), so it needs
// neither a compiler nor FFTW (specs/006-sync-audio-visual/contracts/fft-websocket.md; task T024).
import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "../src/app.js";
import { isAlive, waitFor, sleep } from "./helpers/audio.js";
import { FRAME_BYTES, HOP_SIZE } from "../src/audio/config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const FAKE_FFT = path.join(here, "helpers/fakeFft.js");
const FAKE_FFMPEG = path.join(here, "helpers/fakeFfmpeg.js");

let apps = [];
async function makeApp(audio = {}, flags = []) {
  const app = buildApp({
    logger: false,
    corsOrigins: [],
    audio: { fftBin: process.execPath, fftArgs: [FAKE_FFT, ...flags], ffmpegBin: process.execPath, ffmpegPreArgs: [FAKE_FFMPEG], ...audio },
  });
  await app.ready();
  apps.push(app);
  return app;
}

afterEach(async () => {
  for (const app of apps) await app.close();
  apps = [];
});

/**
 * Opens a connection (in memory, through app.injectWS) and records everything it receives. In memory a
 * clean close only completes after ws's 30 s close timeout, so these tests disconnect with terminate();
 * the clean close is tested over a real socket below.
 */
async function connect(app, url = "/fft?format=pcm", headers = {}) {
  const rec = { texts: [], binaries: [], order: [] };
  let resolveClosed;
  rec.closed = new Promise((r) => (resolveClosed = r));
  const ws = await app.injectWS(url, { headers }, {
    onInit(client) {
      client.on("message", (data, isBinary) => {
        if (isBinary) {
          rec.binaries.push(Buffer.from(data));
          rec.order.push("binary");
        } else {
          const msg = JSON.parse(data.toString());
          rec.texts.push(msg);
          rec.order.push(msg.type);
        }
      });
      client.on("close", (code, reason) => resolveClosed({ code, reason: reason.toString() }));
      client.on("error", () => {});
    },
  });
  rec.ws = ws;
  return rec;
}

/** The pids of every live session's children. */
const childPids = (app) => [...app.audio.sessions].flatMap((s) => s.children.map((c) => c.pid)).filter(Boolean);

async function expectAllClean(app, pids) {
  await waitFor(() => app.audio.active === 0 && app.audio.sessions.size === 0, 2000, "no live sessions");
  await waitFor(() => pids.every((p) => !isAlive(p)), 1500, "every child process to exit");
}

const HOP_BYTES = HOP_SIZE * 4;
const hop = (value = 0) => Buffer.alloc(HOP_BYTES, value); // one hop of float32 samples

describe("/fft protocol", () => {
  test("the first message is the config handshake, with exactly these fields", async () => {
    const app = await makeApp();
    const c = await connect(app);
    await waitFor(() => c.texts.length >= 1, 2000, "config");
    assert.deepEqual(c.texts[0], { type: "config", sampleRate: 22050, fftSize: 512, hopSize: 256, bins: 257, frameBytes: 1028, format: "pcm", window: "hann", magnitude: "raw" });
    assert.equal(c.order[0], "config");
    const pids = childPids(app);
    c.ws.terminate();
    await expectAllClean(app, pids);
  });

  test("ten one-hop chunks come back as ten spectra, in order", async () => {
    const app = await makeApp();
    const c = await connect(app);
    for (let i = 0; i < 10; i++) c.ws.send(hop());
    await waitFor(() => c.binaries.length >= 10, 3000, "10 spectra");
    assert.ok(c.binaries.every((b) => b.length === FRAME_BYTES));
    assert.deepEqual(c.binaries.map((b) => b.readFloatLE(0)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const pids = childPids(app);
    c.ws.terminate();
    await expectAllClean(app, pids);
  });

  test("an unknown format is closed with 1008 before any process starts", async () => {
    const app = await makeApp();
    const c = await connect(app, "/fft?format=wav");
    assert.deepEqual(await c.closed, { code: 1008, reason: "bad format" });
    assert.equal(app.audio.active, 0);
    assert.equal(app.audio.sessions.size, 0);
  });

  test("another website's Origin is closed with 1008; the site's own host is allowed", async () => {
    const app = await makeApp();
    const bad = await connect(app, "/fft", { origin: "https://evil.example", host: "visualization-playground.space" });
    assert.deepEqual(await bad.closed, { code: 1008, reason: "origin not allowed" });
    assert.equal(app.audio.sessions.size, 0);
    const good = await connect(app, "/fft", { origin: "https://visualization-playground.space", host: "visualization-playground.space" });
    await waitFor(() => good.texts.length === 1, 2000, "config");
    const pids = childPids(app);
    good.ws.terminate();
    await expectAllClean(app, pids);
  });

  test("beyond the connection limit, a client is closed with 1013 and the others carry on", async () => {
    const app = await makeApp({ maxConnections: 2 });
    const a = await connect(app);
    const b = await connect(app);
    const c = await connect(app);
    assert.deepEqual(await c.closed, { code: 1013, reason: "too many connections" });
    a.ws.send(hop());
    await waitFor(() => a.binaries.length === 1, 2000, "a still works");
    const pids = childPids(app);
    assert.equal(pids.length, 2);
    a.ws.terminate();
    b.ws.terminate();
    await expectAllClean(app, pids);
  });

  test("raw audio that is not a whole number of samples is closed with 1007", async () => {
    const app = await makeApp();
    const c = await connect(app);
    await waitFor(() => c.texts.length === 1, 2000, "config");
    const pids = childPids(app);
    c.ws.send(Buffer.alloc(2047));
    assert.deepEqual(await c.closed, { code: 1007, reason: "pcm length" });
    await expectAllClean(app, pids);
  });

  test("a message over 64 KiB is closed with 1009", async () => {
    const app = await makeApp();
    const c = await connect(app);
    await waitFor(() => c.texts.length === 1, 2000, "config");
    const pids = childPids(app);
    c.ws.send(Buffer.alloc(70000));
    assert.equal((await c.closed).code, 1009);
    await expectAllClean(app, pids);
  });

  test("no audio for the idle limit closes with 1000 idle", async () => {
    const app = await makeApp({ idleTimeoutMs: 300 });
    const c = await connect(app);
    await waitFor(() => c.texts.length === 1, 2000, "config");
    const pids = childPids(app);
    assert.deepEqual(await c.closed, { code: 1000, reason: "idle" });
    await expectAllClean(app, pids);
  });

  test("an analysis process that dies closes the socket with 1011, and the server carries on", async () => {
    const app = await makeApp({}, ["--exit-after=3"]);
    const c = await connect(app);
    await waitFor(() => c.texts.length === 1, 2000, "config");
    const pids = childPids(app);
    for (let i = 0; i < 4; i++) c.ws.send(hop());
    assert.deepEqual(await c.closed, { code: 1011, reason: "analysis stopped" });
    assert.equal(c.binaries.length, 3);
    await expectAllClean(app, pids);
    assert.equal((await app.inject({ method: "GET", url: "/health" })).statusCode, 200);
  });

  test("input the analysis cannot take is dropped and reported, never queued", async () => {
    const app = await makeApp({}, ["--stall"]);
    const c = await connect(app);
    await waitFor(() => c.texts.length === 1, 2000, "config");
    const [session] = app.audio.sessions;
    for (let i = 0; i < 400; i++) c.ws.send(hop(1)); // 400 KB: far more than the pipe and the stream buffer hold
    await waitFor(() => c.texts.some((t) => t.type === "drop"), 3000, "a drop notice");
    await sleep(100);
    const notices = c.texts.filter((t) => t.type === "drop");
    assert.ok(notices.every((t) => t.where === "input" && t.bytes === HOP_BYTES));
    const reported = notices.reduce((s, t) => s + t.bytes, 0);
    assert.equal(reported, session.stats().droppedInputBytes);
    assert.ok(reported > 400 * HOP_BYTES - 200 * 1024, `most of it was dropped (${reported} bytes)`);
    const pids = childPids(app);
    c.ws.terminate();
    await expectAllClean(app, pids);
  });

  test("encoded mode pipes the bytes through the decoder into the analysis", async () => {
    const app = await makeApp();
    const c = await connect(app, "/fft?format=encoded");
    await waitFor(() => c.texts.length === 1, 2000, "config");
    assert.equal(c.texts[0].format, "encoded");
    const pids = childPids(app);
    assert.equal(pids.length, 2, "ffmpeg and fft");
    for (let i = 0; i < 3; i++) c.ws.send(hop());
    await waitFor(() => c.binaries.length === 3, 3000, "3 spectra");
    c.ws.terminate();
    await expectAllClean(app, pids);
  });

  test("with no program at FFT_BIN the server still runs; the client gets config, then 1011", async () => {
    const app = await makeApp({ fftBin: "/nonexistent/fft", fftArgs: [] });
    const c = await connect(app);
    assert.deepEqual(await c.closed, { code: 1011, reason: "analysis stopped" });
    assert.equal(c.texts[0]?.type, "config");
    await waitFor(() => app.audio.active === 0, 2000, "no live sessions");
    assert.equal((await app.inject({ method: "GET", url: "/health" })).statusCode, 200);
  });

  test("closing the server cleans up every session", async () => {
    const app = await makeApp();
    const a = await connect(app);
    await connect(app);
    await waitFor(() => a.texts.length === 1, 2000, "config");
    const pids = childPids(app);
    assert.equal(pids.length, 2);
    await app.close();
    apps = apps.filter((x) => x !== app);
    await waitFor(() => pids.every((p) => !isAlive(p)), 1500, "every child process to exit");
  });
});

describe("/fft over a real socket", () => {
  test("a normal close from the client ends the session and its process promptly", async () => {
    const app = await makeApp();
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address();
    const ws = new WebSocket(`ws://127.0.0.1:${port}/fft?format=pcm`);
    ws.binaryType = "arraybuffer";
    const got = [];
    ws.onmessage = (ev) => got.push(ev.data);
    await new Promise((r) => (ws.onopen = r));
    await waitFor(() => got.length === 1, 2000, "config");
    ws.send(new Float32Array(HOP_SIZE));
    await waitFor(() => got.length === 2, 2000, "a spectrum");
    assert.equal(got[1].byteLength, FRAME_BYTES);
    const pids = childPids(app);
    const closed = new Promise((r) => (ws.onclose = (ev) => r(ev.code)));
    ws.close(1000, "done");
    assert.equal(await closed, 1000);
    await expectAllClean(app, pids);
  });
});

