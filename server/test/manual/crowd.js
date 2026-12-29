#!/usr/bin/env node
// Manual check (specs/006-sync-audio-visual/quickstart.md §2, step 5). Not run by `npm test`.
//   node test/manual/crowd.js <n> [--url ws://127.0.0.1:3000]
// Opens n clients at once; each streams a different tone for 2 s. Prints each one's peak bin and close code.
import { FFT_SIZE, HOP_SIZE } from "../../src/audio/config.js";
import { SAMPLE_RATE, peakBin, sine, sleep } from "../helpers/audio.js";

const n = Number(process.argv[2] ?? 17);
const i = process.argv.indexOf("--url");
const base = i > 0 ? process.argv[i + 1] : "ws://127.0.0.1:3000";
const HOP_MS = (HOP_SIZE / SAMPLE_RATE) * 1000;

function client(k) {
  return new Promise((resolve) => {
    const freq = 400 + (k % 10) * 300;
    const ws = new WebSocket(`${base}/fft?format=pcm`);
    ws.binaryType = "arraybuffer";
    const peaks = [];
    ws.onmessage = (ev) => typeof ev.data !== "string" && peaks.push(peakBin(new Float32Array(ev.data)));
    ws.onclose = (ev) => resolve({ k, freq, expected: Math.round((freq * FFT_SIZE) / SAMPLE_RATE), peaks, code: ev.code, reason: ev.reason });
    ws.onopen = async () => {
      const s = sine(freq, 2);
      for (let j = 0; j < s.length && ws.readyState === 1; j += HOP_SIZE) {
        ws.send(s.subarray(j, j + HOP_SIZE));
        await sleep(HOP_MS);
      }
      ws.close(1000, "done");
    };
  });
}

const results = await Promise.all(Array.from({ length: n }, (_, k) => client(k)));
for (const r of results) {
  const common = r.peaks.length ? r.peaks.slice(2).sort((a, b) => r.peaks.filter((x) => x === b).length - r.peaks.filter((x) => x === a).length)[0] : "-";
  console.log(`client ${String(r.k + 1).padStart(2)}: ${r.freq} Hz → expected bin ${r.expected}, got ${common} over ${r.peaks.length} spectra; closed ${r.code} ${r.reason}`);
}
