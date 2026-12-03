#!/usr/bin/env node
// Manual check (specs/006-sync-audio-visual/quickstart.md §2, step 3). Not run by `npm test`.
//   node test/manual/encodedFile.js <file> [--url ws://127.0.0.1:3000]
// Sends an encoded audio file (WebM/Opus, MP3, …) in 4 KB chunks to /fft?format=encoded and prints the spectra seen.
import { readFileSync } from "node:fs";
import { peakBin, sleep } from "../helpers/audio.js";

const file = process.argv[2];
if (!file) {
  console.error("usage: node test/manual/encodedFile.js <file> [--url ws://127.0.0.1:3000]");
  process.exit(2);
}
const i = process.argv.indexOf("--url");
const base = i > 0 ? process.argv[i + 1] : "ws://127.0.0.1:3000";
const bytes = readFileSync(file);
const ws = new WebSocket(`${base}/fft?format=encoded`);
ws.binaryType = "arraybuffer";
const peaks = new Map();
const sizes = new Map();
let frames = 0;
ws.onmessage = (ev) => {
  if (typeof ev.data === "string") return console.log(JSON.parse(ev.data));
  sizes.set(ev.data.byteLength, (sizes.get(ev.data.byteLength) ?? 0) + 1);
  const p = peakBin(new Float32Array(ev.data));
  peaks.set(p, (peaks.get(p) ?? 0) + 1);
  frames++;
};
ws.onclose = (ev) => {
  console.log(`closed: ${ev.code} ${ev.reason}; spectra: ${frames}; sizes:`, Object.fromEntries(sizes));
  console.log("most common peak bins:", [...peaks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3));
};
ws.onopen = async () => {
  for (let off = 0; off < bytes.length; off += 4096) {
    ws.send(bytes.subarray(off, off + 4096));
    await sleep(5);
  }
  await sleep(2000);
  ws.close(1000, "done");
};
