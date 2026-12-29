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
| Stored dataset memory, 20 min (SC-010) | **Pass: 17.78 MB**, from a heap snapshot after a 20-minute microphone session on 2026-12-12 (see *Dataset through the microphone* below). A row now holds 7 float32 and 2 float64 columns and 32 bands: 172 bytes. *(Was, by construction: 39 float32 per row, 16.1 MB.)* | heap snapshot through the DevTools protocol |
| Fluid frame rate while reacting (SC-007) | **Pending** | `/studio/__bench` and DevTools on the reference laptop and phone |
| First-try check, 5 people (SC-008) | **Pending** | quickstart §3 rows 1–3 |
| Browser matrix | **Pending** | quickstart §3 rows 1–4 and 11 on Chrome, Firefox, Safari, iOS Safari, Android Chrome |

## Revision of 2026-12-12: browser analysis and the dunes

Measured on 2026-12-12 where a row gives a result. **Environment**: Windows 11. The GPU tests and the walkthrough checks ran in headless Chromium 159 (Playwright's build 1255) on SwiftShader (software WebGL 2 through ANGLE and Vulkan), so their timings are not a real GPU's. The server tests ran in WSL2 Ubuntu with Node 22.23.5 and the real FFTW (`fft` links `libfftw3f.so.3`), without ffmpeg. The walkthrough checks drove the production build (`npm run build`, then `vite preview`) through Playwright, with Chromium's fake microphone (`--use-fake-device-for-media-stream`) and the server stopped. Rows that need a real GPU, a phone, a person or a recording stay **pending**; how to measure them: [quickstart.md §6](./quickstart.md#6-measurements-record-in-measurementsmd).

| What | Target | Result | How |
|---|---|---|---|
| Parity, CPU engine vs `fft.c` (SC-012) | per bin ≤ 1e-3 + 1e-4·value (raw); features within 0.001 / 1 Hz; identical flags | **Pass.** Largest bin deviation 7.63e-6 (0.47% of the bound) over 86 frames × 513 bins. Features: levels within 7.2e-8, spectrum bands within 4.0e-7, centroid within 0.0007 Hz; `onset`, `voiceActive` and `voiceOnset` identical in every frame. `fftFixture.test.js` (`REQUIRE_NATIVE=1`, real FFTW) confirms that the fixture is still `fft.c`'s output. | `fftCpu.test.js` against the committed fixture; the per-feature figures from the same data through `features.js` |
| Parity, GLSL engine vs CPU engine (SC-012) | the same bound, in batches of 1/2/7/32 rows | **Pass on SwiftShader.** Largest \|GLSL − CPU\| 7.629e-6 (0.4% of the bound) in every batch size. End to end, all 86 spectra arrive in order; a result comes 1 animation frame after its dispatch at the median, and at most 3 (148 dispatches). Real GPU: **pending**. | `audioAnalysis.gpu.test.js` |
| Microphone latency, GLSL engine (SC-004) | p95 < 100 ms | **Pending.** (The Microphone panel's `latency ms` read 99 while listening and 88 at Stop, on SwiftShader with the fake device. That figure is not the measurement SC-004 asks for.) | click or syllable recording, 20 events |
| Microphone latency, CPU engine (SC-004) | p95 < 100 ms; GLSL ≤ 2 frames slower | **Pending** | the same, with `?fft=cpu` |
| GLSL engine GPU time per frame (SC-013) | ≤ 0.3 ms | **Pending** | DevTools GPU track, or a timer query in a debug build |
| Analysis main-thread time per frame (SC-013) | ≤ 0.5 ms, either engine | **Pending** | DevTools Performance profile |
| Dunes frame rate while listening (SC-014) | ≥ 50 fps laptop, ≥ 30 fps phone | **Pending** | `/studio/__bench`, DevTools |
| Dunes GPU time per frame | about the blueprint's 0.55–1.08 ms (M2) plus one full-screen pass | **Pending** | as above |
| Dunes response: burst latency, settle time (SC-015) | < 100 ms p95; settle ≤ 2 s; calm speed ≤ 3 s | Settle: **pass in the GPU test**. 6 steps after an onset the dust layer is ×2.16 of calm (×2.21 against the same scene drawn calm); 2 s after the voice it equals the same scene drawn calm (×1.00). The drive is within 1% of calm 3 s after the voice (`mapping.test.js`). Burst latency on a device: **pending**. | `audioDunes.gpu.test.js` check 5; a screen recording for the latency |
| No `/fft` traffic from the studio (SC-016) | none | **Pass.** No request to `/fft`, and no WebSocket at all, while both visualizations listened in the production build. The bundle contains no `/fft`. | Playwright: every request and WebSocket of the pages |
| SwiftShader capabilities in CI | `webgl2`, `floatTarget`, transform feedback | **`webgl2`, `floatTarget`, `halfFloatTarget`; 128 interleaved transform feedback components** (ANGLE, Vulkan 1.3.0, SwiftShader) | `probe.gpu.test.js` |

### Suites and build (T155)

| What | Result |
|---|---|
| `web-client`: `npm test` (jsdom) | **93 files, 1,278 tests, all pass** |
| `web-client`: `npm run test:gpu` | **27 files, 653 tests, all pass** (316 s), including every existing module's GPU tests (FR-030, SC-011) and the dunes' checks 1–8 |
| `web-client`: `npm run build` | **Pass.** `capture.worklet-*.js` is emitted as its own file (research R9); 27 Open Graph pages, `og/studio/audio-dunes.html` among them, with its title, description and `og:image` `/thumbs/audio-dunes.webp` |
| `server`: `npm test` (WSL) | 75 tests: **73 pass, 1 skipped** (the WebM/Opus case: no ffmpeg), **1 failed once**: the 60 s memory soak in `fftRoute.test.js` (RSS +11.2% against a 10% bound). It passed when run again alone. `npm test` does not pass `--expose-gc`, so the test's `gc()` does nothing and RSS is noisy under load. The server's code is unchanged in this revision. |
| `server`: `REQUIRE_NATIVE=1` for `fftProgram.test.js` and `fftFixture.test.js` | **10 of 10 pass** with the real FFTW |
| `server`: `REQUIRE_NATIVE=1 npm test` in full | **Pending**: needs ffmpeg (`sudo apt-get install -y ffmpeg`) |

### Walkthrough checks in the production build (T117, T124, T151)

Automated with Playwright, as described above. "By eye" rows were judged from screenshots.

| Row | Result |
|---|---|
| §3.1 catalog | **Pass.** "Sync Audio Visual" is the first chip after "All" and the first section, with the fluid, then the dunes; both pictures load (320 × 240); the fluid's summary does not mention the server |
| §3.2 before Microphone | **Pass.** Analysis `not started`; Microphone `off — press Microphone and speak` |
| §3.3 Microphone | **Pass**, except `in flight` on SwiftShader. Analysis shows `GPU (GLSL)`. `analysed` and `on gpu` grew at 89.7 per second over the first seconds, and at 86.1 per second (the hop rate) over the 20-minute run below. `in flight` read 2, then 3, against the 0–2 the quickstart expects. It read 4 on the dunes, and 6 just after a context restore (§5.2). On SwiftShader a result can come up to 3 frames after its dispatch (the GLSL parity row), so more windows wait. On a real GPU: **pending**. The fluid's reaction to a voice: **pending** (a person) |
| §3.4 no `/fft` | **Pass** (see SC-016) |
| §3.5 voice only | Covered by the voice detector's tests in `features.test.js` (a fan, hum, hiss, and a click or tap do not count) and the mapping tests; with a microphone: **pending** |
| §3.6 Pause and Play | **Pass.** Paused: `Microphone (paused)` and `analysed` stops; Play resumes |
| §3.7 Download data | **Pass.** The feature-dataset format (44100, 1024, 512, `format`, 32 bands), `"engine": "gpu-glsl"`, timestamps strictly increasing with Δt = 11.610 ms (worst deviation 0.001 ms), with no gap across the pause in §3.6 |
| §3.8 Stop | **Pass.** The Microphone panel returns to `off — press Microphone and speak`; the browser's indicator: **pending** (headless) |
| §4.1 open the dunes | **Pass.** It renders (screenshots), and the Microphone panel invites you to press Microphone |
| §4.2 compare with BP Figure 4 | **Pass, by eye** (T149): sky gradient, blurred dunes fading into haze, dust over them, darker corners |
| §4.3 talk | The engine is `GPU (GLSL)`. The reaction is verified with a stub voice in the GPU test (check 5) and the mapping tests; with a person: **pending** |
| §4.4 settle | See SC-015 |
| §4.5 fan, hum, claps, hiss | Covered by the detector and mapping tests (non-voice frames leave the drive calm); with a microphone: **pending** |
| §4.6 palette while talking | Covered by `instance.test.js` (`setPalette`, no restart); with a microphone: **pending** |
| §4.7 video and PNG | GPU check 6: the canvas is opaque and carries the sky and the vignette; a real recording: **pending** |
| §4.8 `?gpu=off` | **Pass.** The WebGL 2 message in 88 ms (SC-009: 3 s), no action buttons. It now shows over the still dusk sky. The shell's message used to cover the canvas at 92% opacity, which hid the sky (FR-044), so `showMessage` gained `backdrop: "soft"` |
| §4.9 resize | **Pass.** It redraws at the new size with no page errors. `instance.test.js` checks that the new size reaches the renderer and that the motes follow the new count |
| §4.10 Download data | **Pass.** `"engine": "gpu-glsl"`, the same format |
| §5.1 `?fft=cpu` | **Pass.** `CPU (?fft=cpu)`, `on gpu` 0, the download says `"engine": "cpu"` |
| §5.2 lose and restore the context | **Pass.** `CPU (graphics context lost)` at once, `GPU (GLSL)` after the restore; the download says `"mixed"`, and every Δt is 11.61 ms (no gap) |
| §5.3 hidden tab for 30 s | **Pending**: a headless tab never becomes hidden |
| §5.4 WebGL 1 forced | **Pass** on the dev server (the switch is compiled out of production builds): the fluid says `CPU (no WebGL 2)` and works; the dunes show their WebGL 2 message |
| §5.5 server stopped | **Pass** for the catalog and both Sync Audio Visual visualizations (the server was not running); the other visualizations are covered by the jsdom and GPU suites |
| T117: the capture worklet in the production build | **Pass.** The microphone works in `vite preview`, so `capture.worklet-*.js` loads (research R9) |

### Dataset through the microphone (T157, SC-010)

The production build, driven with Playwright as above. The microphone was a 1 kHz sine at 0.9 of full scale: a 10 s, 44.1 kHz, 16-bit WAV written by a script (ffmpeg is not installed here), looped by Chromium's fake capture device (`--use-file-for-fake-audio-capture`, [quickstart.md §7](./quickstart.md)). There were two 20-minute sessions on the fluid. The first downloaded the data after 6 s and after 20 minutes. The second sampled memory after forced garbage collections and ended with a heap snapshot through the DevTools protocol (`HeapProfiler.takeHeapSnapshot`, as DevTools takes it).

| What | Expected | Result |
|---|---|---|
| Format | `sampleRate` 44100, `fftSize` 1024, `hopSize` 512, an `engine` field | **Pass.** 44100, 1024 and 512; `"engine": "gpu-glsl"`; `source` `{ "kind": "mic", "label": "Microphone" }`; 32 spectrum bands |
| Timestamps | steps of 0.011610 s | **Pass.** 0, 0.01161, 0.02322, 0.03483, …: all 467 steps within 0.001 ms of 512/44100 s |
| Levels of a 1 kHz tone | `mid` near 1; `bass` and `treble` near 0 | **Pass.** From the first second on (381 frames), `mid` is 1, and `bass` and `treble` are 0, in every frame. The centroid is 1007.6–1007.7 Hz. |
| A steady tone and the voice detector (observation) | | `voiceActive` from 0.27 s to 2.16 s, then off for the rest of the run. The noise floor is the quietest level of the last 2 s (`features.js`), so a steady sound that starts suddenly counts as voice for about 2 s, then not. |
| SC-010: the last 20 minutes are kept | at least 20 minutes | **Pass.** After 20 minutes 36 s of sound, the store held 103,360 rows, from 35.78 s to 1235.78 s. That is exactly 103,359 hops, so 20 minutes with no gap. The 3,082 oldest rows had been dropped, and the file says so (`"droppedFromStart": 3082`). |
| SC-010: memory of the stored dataset | under 20 MB | **Pass: 17.78 MB.** The heap snapshot after 20 minutes 30 s shows the store's arrays at their full size: one of 13,230,080 bytes (the 32 bands), seven of 413,440 (the float32 columns) and two of 826,880 (the float64 timestamps and centroids). That is 17,777,920 bytes in all, as 103,360 rows × 172 bytes gives. The rest of the page's array buffers came to about 1.1 MB (18.9 MB in all). Its JavaScript heap stayed at 5.8–6.1 MB for the whole session. |
| Memory over the session | flat once the store is full | **Pass.** Array buffers after garbage collection: 1.84 MB at the start, 6.75 MB at 5 minutes, 12.39 at 10, 18.9 at 15 and 18.88 at 20. The store doubles its arrays as it fills, from 4,096 rows up to 103,360 (reached at about 12.7 minutes), and then keeps that size. Without forced garbage collection (the first session), array buffers read up to 29.7 MB: the arrays a doubling replaces wait for the next major collection (11.3 MB after the last one). |
| The engine over 20 minutes (observation) | | The second session's download says `"engine": "mixed"`. The analyser gives the CPU every window that has waited more than 100 ms (its takeover, `analyser.js`). Most likely that happened while the forced garbage collections and the snapshot blocked the page. The rows stayed consecutive (above). |
