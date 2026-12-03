# Measurements: Sync Audio Visual

The numbers the PR has to quote: server latency (server task acceptance), sync offset (SC-003), mic latency (SC-004), memory (SC-005, SC-010), frame rate (SC-007) and first-try times (SC-008). Each row says how it was measured. **Pending** means it has not been measured yet, and the row says what is needed.

## Environment of the local runs (2026-12-03)

- WSL2 (Linux 5.15), Node 22.23.5. No `sudo`, so neither FFTW nor ffmpeg could be installed, and Chromium's system libraries were missing (the GPU test project cannot start).
- **`fft.c` was compiled unchanged against a direct-DFT stand-in for FFTW** (a test-only header in a scratch directory, not in the repository). The stand-in computes the same transform, so sizes, bins and magnitudes are the program's real output, but it is about 1,000× slower than FFTW (about 10 ms per frame instead of microseconds). **Timing measured with it is not FFTW's timing.**

## Server (US1)

| What | Result | How |
|---|---|---|
| Spectrum size, 1 kHz peak bin | 2052 bytes every time, peak bin 23 (raw 247.9; 255.75 at the bin centre) | `test/native/fftProgram.test.js`, `test/native/fftRoute.test.js`, `test/manual/pcmTone.js`, all against the stand-in build |
| 17th client | closed 1013 "too many connections"; clients 1–16 got their own correct bins | `test/manual/crowd.js 17` |
| Processes left after disconnects, kills and closes | none | protocol and native tests (`isAlive` on every child pid) and `pgrep` after the manual runs |
| Memory at 10× real time | flat (within 10%) over 20 s locally | `test/native/fftRoute.test.js` with `SOAK_SECONDS=20`. CI runs the full 60 s. |
| Steady-state latency in `pcm` mode (window complete → spectrum received) | **Local, real FFTW: median 0.5 ms, p95 0.8 ms** (`pcmTone.js --latency`, 20 clicks). Earlier stand-in figures follow. Production: **pending**. Locally with the stand-in: median 65.7 ms, p95 91.7 ms over 20 clicks. This is dominated by the stand-in's ~10 ms per frame, so it is not representative. | `node test/manual/pcmTone.js --latency`. To do: run it against the deployed server, or locally with `libfftw3-dev` installed. |
| First-spectrum time | **Production, with `FFTW_MEASURE`: 25.4 s** (config after 0.57 s; every chunk dropped until then; full rate, about 86 spectra/s, after). Local real FFTW with `FFTW_ESTIMATE`: immediate. Production with `FFTW_ESTIMATE`: **pending** Deploy FFT. | 30 s real-time 1 kHz stream to `wss://visualization-playground.space/fft` (scratch script), `head -c 2048 /dev/zero \| ./fft` locally |
| Encoded mode (WebM/Opus) | **Pending (ffmpeg).** Covered in CI by `fftRoute.test.js` step 3. The wiring is tested locally with a pass-through decoder (`fft.protocol.test.js`). | |

## Studio (US2–US6)

| What | Result | How |
|---|---|---|
| Sync offset, file (SC-003) | **Pending** | quickstart §4: click track, screen recording, 20 clicks |
| Mic latency (SC-004) | **Pending** | quickstart §3 row 11 and §6 |
| Stored dataset memory, 20 min (SC-010) | By construction: 103,360 rows × 39 float32 = 16.1 MB (`featureStore.test.js` checks the capacity). A heap snapshot is **pending**. | |
| Fluid frame rate while reacting (SC-007) | **Pending** | `/studio/__bench` and DevTools on the reference laptop and phone |
| First-try check, 5 people (SC-008) | **Pending** | quickstart §3 rows 1–3 |
| Browser matrix | **Pending** | quickstart §3 rows 1–4 and 11 on Chrome, Firefox, Safari, iOS Safari, Android Chrome |
