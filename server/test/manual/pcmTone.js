#!/usr/bin/env node
// Manual check (specs/006-sync-audio-visual/quickstart.md §2, steps 2, 7 and 8). Not run by `npm test`.
//   node test/manual/pcmTone.js [--url ws://127.0.0.1:3000] [--seconds 5] [--speed 1] [--freq 1000] [--latency]
// Streams a sine (or, with --latency, a click every 500 ms) to /fft?format=pcm in one-hop chunks and prints the
// config message, the spectrum sizes seen, the peak bin and any drop notices. With --latency it prints, for each
// click, the time from sending the chunk that completes the click's analysis window to receiving that spectrum.
import { HOP_SIZE as HOP } from "../../src/audio/config.js";
import { SAMPLE_RATE, peakBin, sine, clickTrack, sleep } from "../helpers/audio.js";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith("--") ? true : v;
};
const base = arg("url", "ws://127.0.0.1:3000");
const seconds = Number(arg("seconds", 5));
const speed = Number(arg("speed", 1));
const freq = Number(arg("freq", 1000));
const latency = Boolean(arg("latency", false));

const HOP_MS = (HOP / SAMPLE_RATE) * 1000;
const samples = latency ? clickTrack(seconds) : sine(freq, seconds);
const ws = new WebSocket(`${base}/fft?format=pcm`);
ws.binaryType = "arraybuffer";

const sizes = new Map();
const peaks = new Map();
let drops = 0;
let frames = 0;
const sentAt = []; // send time of chunk k (the chunk that ends at sample (k+1)·HOP)
const latencies = [];

ws.onmessage = (ev) => {
  if (typeof ev.data === "string") {
    const msg = JSON.parse(ev.data);
    if (msg.type === "config") console.log("config:", msg);
    else if (msg.type === "drop") {
      drops++;
      if (drops <= 5) console.log("drop:", msg);
    }
    return;
  }
  const f = new Float32Array(ev.data);
  sizes.set(ev.data.byteLength, (sizes.get(ev.data.byteLength) ?? 0) + 1);
  const p = peakBin(f);
  peaks.set(p, (peaks.get(p) ?? 0) + 1);
  // fft.c: frame f's window ends with chunk f (zero-based); a click at sample c is centred in frame round(c / HOP).
  if (latency && sentAt[frames] !== undefined) {
    const startSample = frames * HOP;
    const isClickFrame = samples.slice(Math.max(0, startSample - HOP), startSample + HOP).some((v) => v > 0.5) && f[46] > 10;
    if (isClickFrame && (latencies.length === 0 || frames - latencies.at(-1).frame > 20)) {
      latencies.push({ frame: frames, ms: performance.now() - sentAt[frames] });
    }
  }
  frames++;
};
ws.onclose = (ev) => {
  console.log(`closed: ${ev.code} ${ev.reason}`);
  report();
};

function report() {
  console.log("spectra:", frames, "sizes:", Object.fromEntries(sizes));
  const top = [...peaks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  console.log("most common peak bins:", top.map(([bin, n]) => `${bin} (${n}×)`).join(", "));
  if (drops) console.log("drop notices:", drops);
  if (latency && latencies.length) {
    const ms = latencies.map((l) => l.ms).sort((a, b) => a - b);
    console.log(`latency over ${ms.length} clicks: median ${ms[Math.floor(ms.length / 2)].toFixed(1)} ms, p95 ${ms[Math.min(ms.length - 1, Math.ceil(ms.length * 0.95) - 1)].toFixed(1)} ms`);
  }
}

ws.onopen = async () => {
  const start = performance.now();
  for (let i = 0, k = 0; i < samples.length; i += HOP, k++) {
    if (ws.readyState !== 1) return;
    ws.send(samples.subarray(i, i + HOP));
    sentAt[k] = performance.now();
    const wait = start + ((k + 1) * HOP_MS) / speed - performance.now();
    if (wait > 1) await sleep(wait);
  }
  await sleep(500);
  ws.close(1000, "done");
};
