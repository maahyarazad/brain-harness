#!/usr/bin/env node
// Stands in for ffmpeg in the protocol tests: copies stdin to stdout unchanged (the "encoded" bytes are
// already raw float32), so the encoded-mode wiring can be tested without ffmpeg. Exits 0 on EOF.
process.stdout.on("error", () => process.exit(0));
process.stdin.pipe(process.stdout);
process.stdin.on("end", () => process.stdout.end());
