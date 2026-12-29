#!/usr/bin/env node
// Stands in for the fft program (fft.c) in the protocol tests, so they need neither a compiler nor FFTW.
// Like fft.c it writes one spectrum-sized frame after every hop of samples (sizes from media.config.js) it reads,
// immediately, and exits 0 on EOF. Element 0 of each frame is its running index; the rest are 0.
//
// Flags:
//   --exit-after=N   exit with code 1 after N frames (a crash)
//   --stall          never read stdin (the pipe fills up, so the server has to drop input)
//   --burst=N        write N frames at once on start (exercises re-framing and the output skip path)
//   --pid-file=PATH  write this process's pid to PATH on start
import { writeFileSync } from "node:fs";
import { BINS as FRAME_FLOATS, HOP_SIZE } from "../../src/audio/config.js";

const HOP_BYTES = HOP_SIZE * 4;

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = "true"] = a.replace(/^--/, "").split("=");
    return [k, v];
  })
);
const exitAfter = args["exit-after"] ? Number(args["exit-after"]) : Infinity;
const burst = args.burst ? Number(args.burst) : 0;
if (args["pid-file"]) writeFileSync(args["pid-file"], String(process.pid));

let index = 0;
function frame() {
  const f = Buffer.alloc(FRAME_FLOATS * 4);
  f.writeFloatLE(index++, 0);
  return f;
}

process.stdout.on("error", () => process.exit(0)); // the reader went away (like SIGPIPE)

if (burst) {
  const all = [];
  for (let i = 0; i < burst; i++) all.push(frame());
  process.stdout.write(Buffer.concat(all));
}

if (args.stall) {
  // Keep the process alive without reading stdin.
  setInterval(() => {}, 1 << 30);
} else {
  let pending = 0;
  process.stdin.on("data", (chunk) => {
    pending += chunk.length;
    while (pending >= HOP_BYTES) {
      pending -= HOP_BYTES;
      process.stdout.write(frame());
      if (index >= exitAfter) process.exit(1);
    }
  });
  process.stdin.on("end", () => process.exit(0));
}
