// The server task's test plan, steps 2–6, against the real fft program over a real socket
// (specs/006-sync-audio-visual/quickstart.md §2, contracts/fft-websocket.md § Guarantees; task T027).
// Skipped when the program (or ffmpeg) is missing, unless REQUIRE_NATIVE=1 (CI).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildApp } from "../../src/app.js";
import { BINS, FFT_SIZE, HOP_SIZE } from "../../src/audio/config.js";
import { SAMPLE_RATE, fftBin, nativeSkip, hasFfmpeg, sine, peakBin, waitFor, isAlive, sleep } from "../helpers/audio.js";

const skip = nativeSkip();
const skipFfmpeg = skip || nativeSkip({ needFfmpeg: true });
const HOP_MS = (HOP_SIZE / SAMPLE_RATE) * 1000;

const apps = [];
after(async () => {
  for (const a of apps) await a.close();
});

async function startServer(audio = {}) {
  const app = buildApp({ logger: false, corsOrigins: [], audio: { fftBin: fftBin(), ...audio } });
  await app.listen({ port: 0, host: "127.0.0.1" });
  apps.push(app);
  return { app, url: `ws://127.0.0.1:${app.server.address().port}` };
}

/** `keepFrames: false` only counts spectra, so a long run does not fill the test's own memory with them. */
function open(url, { keepFrames = true } = {}) {
  const ws = new WebSocket(url);
  ws.binaryType = "arraybuffer";
  const rec = { ws, texts: [], frames: [], frameCount: 0 };
  rec.closed = new Promise((r) => (ws.onclose = (ev) => r({ code: ev.code, reason: ev.reason })));
  ws.onmessage = (ev) => {
    if (typeof ev.data === "string") rec.texts.push(JSON.parse(ev.data));
    else {
      rec.frameCount++;
      if (keepFrames) rec.frames.push(new Float32Array(ev.data));
    }
  };
  rec.opened = new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  return rec;
}

/** Streams float32 samples in one-hop chunks, paced at `speed` × real time. */
async function stream(ws, samples, speed = 1) {
  const start = performance.now();
  for (let i = 0, k = 0; i < samples.length; i += HOP_SIZE, k++) {
    if (ws.readyState !== 1) return;
    ws.send(samples.subarray(i, i + HOP_SIZE));
    const due = start + ((k + 1) * HOP_MS) / speed;
    const wait = due - performance.now();
    if (wait > 1) await sleep(wait);
  }
}

const childPids = (app) => [...app.audio.sessions].flatMap((s) => s.children.map((c) => c.pid)).filter(Boolean);

test("2: pcm, a real-time 1 kHz sine → every message one spectrum, peak bin 23", { skip }, async () => {
  const { url } = await startServer();
  const c = open(`${url}/fft?format=pcm`);
  await c.opened;
  await stream(c.ws, sine(1000, 1));
  await waitFor(() => c.frames.length >= 80, 3000, "spectra");
  assert.equal(c.texts[0].type, "config");
  for (const f of c.frames) assert.equal(f.length, BINS);
  for (const f of c.frames.slice(2)) assert.equal(peakBin(f), 23);
  c.ws.close();
  await c.closed;
});

test("3: encoded, a WebM/Opus 1 kHz tone sent in 4 KB chunks → peak bin 23", { skip: skipFfmpeg }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "fft-"));
  try {
    const file = path.join(dir, "test.webm");
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=1000:duration=5", "-c:a", "libopus", "-f", "webm", file]);
    const bytes = readFileSync(file);
    const { url } = await startServer();
    const c = open(`${url}/fft?format=encoded`);
    await c.opened;
    for (let i = 0; i < bytes.length; i += 4096) {
      c.ws.send(bytes.subarray(i, i + 4096));
      await sleep(5);
    }
    await waitFor(() => c.frames.length >= 100, 10000, "spectra from the decoded file");
    const steady = c.frames.slice(10, -10);
    assert.ok(steady.length > 50);
    for (const f of steady) assert.equal(peakBin(f), 23);
    c.ws.close();
    await c.closed;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("4: a client killed abruptly leaves no analysis process behind (within 1 s)", { skip }, async () => {
  const { app, url } = await startServer();
  const script = `const ws = new WebSocket(${JSON.stringify(`${url}/fft?format=pcm`)}); ws.onopen = () => setInterval(() => ws.send(new Float32Array(${HOP_SIZE})), 11);`;
  const client = spawn(process.execPath, ["-e", script], { stdio: "ignore" });
  await waitFor(() => app.audio.sessions.size === 1, 5000, "the client to connect");
  const pids = childPids(app);
  assert.equal(pids.length, 1);
  await sleep(200);
  client.kill("SIGKILL");
  await waitFor(() => pids.every((p) => !isAlive(p)), 1500, "the fft process to exit");
  await waitFor(() => app.audio.active === 0, 1500, "the session to end");
});

test("5: ten clients get independent, correct spectra; with the default limit, client 17 is refused with 1013", { skip }, async () => {
  const { url } = await startServer();
  const clients = Array.from({ length: 16 }, () => open(`${url}/fft?format=pcm`));
  await Promise.all(clients.map((c) => c.opened));
  await waitFor(() => clients.every((c) => c.texts.length === 1), 3000, "16 handshakes");
  const extra = open(`${url}/fft?format=pcm`);
  assert.deepEqual(await extra.closed, { code: 1013, reason: "too many connections" });

  const freqs = clients.slice(0, 10).map((_, i) => 400 + i * 300);
  await Promise.all(clients.slice(0, 10).map((c, i) => stream(c.ws, sine(freqs[i], 0.5))));
  await waitFor(() => clients.slice(0, 10).every((c) => c.frames.length >= 38), 5000, "spectra for every client");
  clients.slice(0, 10).forEach((c, i) => {
    const expected = Math.round((freqs[i] * FFT_SIZE) / SAMPLE_RATE);
    for (const f of c.frames.slice(2)) assert.ok(Math.abs(peakBin(f) - expected) <= 1, `client ${i}: ${peakBin(f)} vs ${expected}`);
  });
  for (const c of clients) c.ws.close();
  await Promise.all(clients.map((c) => c.closed));
});

test("6: killing the fft process mid-stream closes the socket with 1011; the server stays up", { skip }, async () => {
  const { app, url } = await startServer();
  const c = open(`${url}/fft?format=pcm`);
  await c.opened;
  const streaming = stream(c.ws, sine(1000, 3));
  await waitFor(() => c.frames.length > 5, 3000, "some spectra");
  const [pid] = childPids(app);
  process.kill(pid, "SIGKILL");
  assert.deepEqual(await c.closed, { code: 1011, reason: "analysis stopped" });
  await streaming;
  assert.equal((await app.inject({ method: "GET", url: "/health" })).statusCode, 200);
});

test("memory stays flat while a client sends 10× faster than real time (the drop path)", { skip, timeout: 180000 }, async () => {
  const seconds = Number(process.env.SOAK_SECONDS ?? 60);
  const { url } = await startServer();
  // This process is both the server and the client: the client must not keep what it receives, or its own
  // memory grows with every spectrum (real FFTW keeps up at 10×, so about 860 come back each second).
  const c = open(`${url}/fft?format=pcm`, { keepFrames: false });
  await c.opened;
  const chunk = sine(1000, HOP_SIZE / SAMPLE_RATE);
  const end = performance.now() + seconds * 1000;
  let baseline = null;
  let sent = 0;
  while (performance.now() < end && c.ws.readyState === 1) {
    for (let i = 0; i < 10; i++) c.ws.send(chunk);
    sent += 10;
    if (baseline === null && performance.now() > end - (seconds - 5) * 1000) {
      global.gc?.();
      baseline = process.memoryUsage().rss;
    }
    await sleep(HOP_MS);
  }
  global.gc?.();
  const final = process.memoryUsage().rss;
  const dropped = c.texts.filter((t) => t.type === "drop" && t.where === "input").reduce((s, t) => s + t.bytes, 0);
  c.ws.close();
  await c.closed;
  // With real FFTW the analysis may well keep up at 10× (then nothing is dropped); either way memory must stay
  // flat. The drop path itself is tested deterministically in fft.protocol.test.js (--stall).
  assert.ok(c.frameCount > 0, "spectra came back");
  assert.ok(final <= baseline * 1.1, `rss grew from ${baseline} to ${final} after sending ${sent} chunks (${dropped} bytes dropped, ${c.frameCount} spectra received)`);
});
