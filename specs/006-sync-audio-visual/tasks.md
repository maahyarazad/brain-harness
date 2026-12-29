---

description: "Task list for Sync Audio Visual: audio analysis (the server's FFTW, then in the browser with a GLSL FFT and a CPU fallback) driving the fluid simulation and the dunes"
---

# Tasks: Sync Audio Visual — audio analysis driving the fluid simulation and the dunes

**Input**: Design documents from `specs/006-sync-audio-visual/` (revised 2026-12-12)

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Requested. SC-011 requires automated tests for every new piece, and plan.md and research R17 and R30 define them. Test tasks come first in each phase and must fail before their implementation tasks are done.

**Organization**: Tasks are grouped by user story (spec.md), so each story can be built and checked on its own.

- **Phases 1–9 (T001–T083)** are the 2026-12-03 plan, and they are built. Their open tasks are either still valid (T040), or **superseded** by the revision. A superseded task is struck through, has no checkbox, and names the task that replaces it.
- **Phases 10–13 (T084–T159)** are the 2026-12-12 revision: the analysis moves into the browser (US7), and the audio-reactive dunes join the section (US8).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1 to US8)
- Paths are relative to the repository root: `server/`, `web-client/`, `.github/`, `deploy/`, `docs/`, and `fft.c` at the root

## Fixed facts every task relies on

- **The FFTW program is the user's `fft.c` at the repository root, used unchanged.** N = 1024, hop = 512, 513 bins, 2052 bytes per spectrum, symmetric Hann, raw magnitudes, no arguments, and half a window of zeros at the start (so frame `f`'s window centre is sample `f·512`). Do **not** edit `fft.c` in this feature. Only `.github/workflows/deploy-fft.yml` builds or installs it on the server, at `/var/www/brain-harness/fft/fft`. Build it everywhere with `cc -O2 -Wall -Wextra -o fft fft.c -lfftw3f -lm`, never with `-std=c11` ([contracts/fft-program.md](./contracts/fft-program.md)).
- **Browser scaling of raw magnitudes**: `m_k = raw_k · 4/1023` for `0 < k < 512`, and `raw_k · 2/1023` for `k = 0` and `k = 512` ([contracts/feature-dataset.md](./contracts/feature-dataset.md)).
- **Timestamps**: `(f·512 + droppedSamplesBefore(f)) / 44100`. This is the window centre, and 0 for the first frame ([research R11](./research.md#r11-keeping-sound-and-picture-in-sync)).
- **Server tests** use `node:test` (`cd server && npm test`). **Web tests** use Vitest + jsdom (`cd web-client && npm test`). **GPU tests** use `npm run test:gpu` (headless Chromium).

**Fixed facts for the revision (Phases 10–13)**:

- **The browser reproduces `fft.c`.**
  - `ANALYSIS = { sampleRate: 44100, fftSize: 1024, hopSize: 512, bins: 513 }`, with a half-zero start, a symmetric Hann window and **raw** magnitudes (a full-scale sine reads 255.75).
  - `features.js`, the voice detector, the sync clock's formulas and the dataset format do not change.
  - The parity bounds: per bin `|a − b| ≤ 1e-3 + 1e-4·|b|`; feature levels within 0.001; centroid within 1 Hz; identical `onset`, `voiceActive` and `voiceOnset` ([audio-analysis.md](./contracts/audio-analysis.md)).
- **Two engines, one order.**
  - The GLSL engine runs only on the visualization's own toolkit handle, and only with WebGL 2, `caps.floatTarget` and a passing self-test. The CPU engine always works.
  - Spectra are emitted strictly in window order, each exactly once.
  - Windows that have waited more than 100 ms for the GPU go to the CPU. A lost context re-analyses every undelivered window on the CPU.
  - When more than 2 s of windows are undelivered, the oldest are dropped and reported, which becomes `clock.noteDropped({ frames })`.
- **The studio never connects to `/fft`.** Do not modify `fft.c`, `server/src/**`, nginx or the server's deploy. The revision adds only `server/test/native/fftFixture.test.js`, `server/test/manual/makeFftFixture.js` and one step in `.github/workflows/deploy-fft.yml`.
- **GL state after direct `gpu.gl` calls**: no vertex array bound, `RASTERIZER_DISCARD` off, no transform feedback object or transform feedback buffer bound, no pixel-pack or pixel-unpack buffer bound, and attribute arrays other than 0 disabled with a divisor of 0 ([gpu-toolkit-webgl2.md §5](./contracts/gpu-toolkit-webgl2.md)).
- **Module rules**:
  - no `Math.random`: use `ctx.rng` or a seeded hash;
  - fixed steps of 1/60 s, with no clock read in `step()`;
  - `create()` starts no audio and no analysis;
  - `render()` changes no simulation state;
  - in jsdom, `openGpu` returns null and `create()` returns the unsupported instance.
- **The dunes' numbers come only from `web-client/src/studio/visualizations/audioDunes/config.js`**, which `glslConstants()` turns into GLSL `const` declarations. The blueprint is `dunes-glsl-architecture.pdf` at the repository root, cited as "BP §n".

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependencies, settings, proxies and test helpers that later phases use.

- [X] T001 Add the line `/fft` to `.gitignore` (the locally built binary at the repository root; `fft.c` stays tracked), with a comment saying the binary is built from `fft.c` and installed on the server only by `deploy-fft.yml`
- [X] T002 In `server/package.json`, add the dependency `"@fastify/websocket": "^11.3.8"` and the script `"build:fft": "cd .. && cc -O2 -Wall -Wextra -o fft fft.c -lfftw3f -lm"`. Run `npm install` in `server/` so `server/package-lock.json` is updated.
- [X] T003 [P] Add commented settings to `server/.env.example`: `SAMPLE_RATE=44100`, `MAX_CONNECTIONS=16`, `IDLE_TIMEOUT_MS=60000`, `FFT_BIN=` (development default `<repo>/fft`; production `/var/www/brain-harness/fft/fft`, written by the server deploy), `FFMPEG_BIN=ffmpeg`. Add a note that the FFT size (1024) and hop (512) are fixed by `fft.c` and are not settings.
- [X] T004 [P] In `web-client/vite.config.js`, add the dev proxy entry `"/fft": { target: "ws://127.0.0.1:3000", ws: true }` next to `/api` and `/health`
- [X] T005 [P] Create `server/test/helpers/audio.js` using **Node built-ins only**, because `deploy-fft.yml` runs tests without `npm ci`. Export:
  - `sine(freqHz, seconds, sampleRate = 44100, amplitude = 1)` → `Float32Array`
  - `clickTrack(seconds, everySeconds = 0.5)`
  - `toBuffer(float32Array)` (little-endian bytes)
  - `framesOf(buffer, frameBytes = 2052)` → `Float32Array[]`
  - `peakBin(frame)`
  - `fftBin()`: `process.env.FFT_BIN` or `<repo>/fft`
  - `hasFfmpeg()`
  - `nativeSkip({ needFfmpeg = false })`: returns a skip-reason string when the binary (or ffmpeg) is missing, throws when `process.env.REQUIRE_NATIVE === "1"`, and returns `false` when everything is present
  - `pgrepCount(pattern)` (uses `pgrep -f`; 0 when none)
- [X] T006 [P] Create `server/test/helpers/fakeFft.js`, an executable Node script that stands in for `fft` in protocol tests. It reads stdin, and after every 2048 bytes (512 samples) received, writes one 2052-byte frame immediately: 513 float32, element 0 = running frame index, the rest 0. It exits 0 on EOF. Argument flags:
  - `--exit-after=N`: exit with code 1 after N frames (simulates a crash)
  - `--stall`: never read stdin (fills the pipe, to exercise the input drop path)
  - `--burst=N`: on start, write N frames at once (exercises re-framing and the output skip path)
- [X] T007 [P] Create `web-client/src/__tests__/helpers/audioStubs.js` with injectable fakes for the audio-client deps ([contracts/audio-client.md](./contracts/audio-client.md)):
  - `FakeAudioContext`: `sampleRate`, a settable `currentTime` and `outputLatency`, `getOutputTimestamp()`, `state` with `suspend`/`resume`/`close`, `audioWorklet.addModule` (resolves or rejects on demand), `createMediaElementSource`, `createMediaStreamSource`, `createDelay(max)` with `delayTime` recording `value` and `linearRampToValueAtTime` calls, `createGain`, `destination`; nodes record `connect`/`disconnect`
  - `FakeAudioWorkletNode`, whose `port` lets a test emit `{ samples, startFrame }` batches
  - `fakeGetUserMedia({ result: "allow" | "NotAllowedError" | "NotFoundError" })` returning a stream whose tracks record `stop()`
  - `FakeWebSocket`: records `sent`, has a settable `bufferedAmount`, and `deliverText(obj)`, `deliverBinary(float32Array)`, `serverClose(code, reason)`, `failToConnect()`
  - `FakeAudioElement`: `play`/`pause`, settable `currentTime`, `duration`, and dispatchable `canplay`, `ended` and `error` events
  - `createObjectURL` / `revokeObjectURL` spies

**Checkpoint**: Dependencies installed, settings documented, helpers ready.

---

## Phase 2: Foundational (studio audio core: blocks US2–US6; US1 needs only Phase 1)

**Purpose**: The browser-side pieces every studio story needs: resampling, scaling and features, the sync clock, the `/fft` client and the capture worklet. Also the fluid hook and the two shell hooks the new module plugs into.

**⚠️ CRITICAL**: No work on US2–US6 can begin until this phase is complete. US1 (the server) can run in parallel with this phase.

### Tests for the foundation (write first; they must fail)

- [X] T008 [P] Write `web-client/src/__tests__/studio/audio/resampler.test.js` per [audio-client.md § resampler.js](./contracts/audio-client.md):
  - a 1 kHz sine at 48 kHz resampled to 44.1 kHz has its spectral peak at 1 kHz (check with a direct DFT at a few frequencies)
  - 1 s of input gives `44100 ± 1` samples
  - splitting the input at every point in a short sequence gives output identical (1e-6) to unsplit input
  - equal rates pass the values through unchanged
  - `reset()` clears the carried state
- [X] T009 [P] Write `web-client/src/__tests__/studio/audio/features.test.js` with every known answer in [feature-dataset.md § Known answers](./contracts/feature-dataset.md) (`sampleRate` 44100, `fftSize` 1024, raw input). Also check:
  - the raw→scaled factors (`4/1023`; `2/1023` at bins 0 and 512)
  - the 32-band edges (`20·(F/20)^(i/32)`, `F = 20000`)
  - that the extractor throws on a length ≠ 513
  - that `reset()` clears onset history
  - the onset refractory period (120 ms ≈ 11 frames)
- [X] T010 [P] Write `web-client/src/__tests__/studio/audio/syncClock.test.js` per [audio-client.md § syncClock.js](./contracts/audio-client.md) and research R11, with frame `f`'s centre at `f·512 + dropped`:
  - due times with zero latency
  - a late frame is returned immediately and counted
  - file-mode `D` starts at 0.25, rises once by `p95(lateness) + 0.05` under a constant extra 200 ms, never falls, caps at 1.0, and fires `onDelayChange`
  - `noteDropped({ samples })` shifts later timestamps by exactly the dropped time, and `noteDropped({ frames })` advances the index
  - the mic-mode `latencyMs` median uses the window end (`centre + 512`)
  - the catch-up rule (frames more than 0.5 s overdue collapse to the newest)
- [X] T011 [P] Write `web-client/src/__tests__/studio/audio/fftClient.test.js` using `FakeWebSocket`:
  - `ready` resolves with the `config` message
  - binary frames of 2052 bytes reach `onSpectrum` as `Float32Array(513)`
  - a wrong-length binary closes with `FftError("protocol")`
  - `drop` messages reach `onDrop`
  - each close mapping in [audio-client.md § fftClient.js](./contracts/audio-client.md): failure before `config` gives `unreachable`, 1013 `busy`, 1008 `refused`, 1011 or an unexpected close `lost`, 1000 `idle` gives `idle`, and no `config` within 5 s gives `unreachable` (fake timers)
  - `send` returns `false` and does not send when `bufferedAmount > 65536`
  - `fftUrl()` gives `wss:`/`ws:` on the page host, or the `VITE_API_BASE_URL` host
- [X] T012 [P] Write `web-client/src/__tests__/gpu/fluid.inject.gpu.test.js` (written; not run locally: Chromium lacks system libraries here, so it runs in CI gpu-tests.yml) (GPU project, same harness as `fluid.gpu.test.js`):
  - `createFluidInstance(…, { opening: false })` starts with total dye 0, and `reset()` leaves it 0
  - `inject([{ x: 0.5, y: 0.25, dx: 0, dy: 0.02, color: [1, 0.5, 0.2], gain: 8, radiusScale: 1.8 }])` then `step()` raises dye near (0.5, 0.25) above zero
  - the default `createFluidInstance(…)` still produces the same opening scene as before (re-run the existing `fluid.gpu.test.js` unchanged)
- [X] T013 [P] Extend `web-client/src/__tests__/studio/viewerContract.test.jsx` and `web-client/src/__tests__/studio/core/moduleContext.test.js` per [audio-fluid-module.md §7](./contracts/audio-fluid-module.md):
  - the Play and Pause buttons call `instance.setPlaying(true)` and `(false)` once each
  - a `visibilitychange` to hidden does not call it
  - `ctx.requestPlay()` starts a paused loop under reduced motion "on" and calls `setPlaying(true)`, does nothing when already playing, and does nothing after dispose
  - a module without `setPlaying` behaves exactly as before

### Implementation of the foundation

- [X] T014 [P] Implement `web-client/src/studio/audio/resampler.js`: `createResampler({ fromRate, toRate })` → `{ push(Float32Array): Float32Array, reset() }`, a streaming linear interpolator that carries the fractional position and the last sample, with pass-through when the rates are equal (research R10)
- [X] T015 [P] Implement `web-client/src/studio/audio/features.js`: `createFeatureExtractor({ sampleRate, fftSize, hopSize })` → `extract(rawMagnitudes, timestamp)` returning `{ timestamp, spectrum[32], bass, mid, treble, power, centroid, onset }`, plus `extract.reset()`. Implement exactly the scaling and definitions in [feature-dataset.md § Definitions](./contracts/feature-dataset.md). Pure: no DOM, no clock, no `Math.random`.
- [X] T016 [P] Implement `web-client/src/studio/audio/syncClock.js`: `createSyncClock({ mode, sampleRate, fftSize, hopSize, onDelayChange })` with `start(t0)`, `noteSent(n)`, `noteDropped({ samples, frames })`, `nextFrame(arrivalContextTime)`, `takeDue(nowContextTime, queue)`, and the getters `delay` and `latencyMs`. Use the formulas in research R11 and [data-model.md §2.2](./data-model.md). Every time is passed in, and the clock never reads one itself.
- [X] T017 [P] Implement `web-client/src/studio/audio/fftClient.js`: `fftUrl()` and `connectFft({ url, format = "pcm", WebSocketImpl = globalThis.WebSocket })` with `ready`, `onSpectrum`, `onDrop`, `onClose`, `send(Float32Array)` (client-side drop above 64 KiB `bufferedAmount`) and `close()`. Also export `class FftError extends Error { code }` with the codes in [audio-client.md](./contracts/audio-client.md). Set `binaryType = "arraybuffer"`.
- [X] T018 [P] Create `web-client/src/studio/audio/capture.worklet.js`: `registerProcessor("sva-capture", …)`, an AudioWorkletProcessor that averages the input channels to mono, fills a 512-frame batch, and posts `{ samples, startFrame }` with `[samples.buffer]` transferred (`startFrame` = `currentFrame` at the first sample). No outputs, no imports. `process()` returns `true`.
- [X] T019 Change `web-client/src/studio/visualizations/fluid/gpu.js`:
  - add an options argument `createFluidInstance(canvas, gpu, config, ctx, { opening = true } = {})`; when `opening` is false, skip `queueOpening()` at creation and in `reset()`
  - add `inject(splats)` to the returned instance; it calls the existing `queue(...splats)` and `scheduleRender()`
  - keep everything else byte-for-byte equivalent in behaviour ([audio-fluid-module.md §3](./contracts/audio-fluid-module.md))
- [X] T020 Add `requestPlay` to `web-client/src/studio/core/moduleContext.js`: a new `onPlayRequest = () => {}` option, and `ctx.requestPlay = () => !disposed && onPlayRequest()`
- [X] T021 Wire the shell hooks in `web-client/src/studio/components/Viewer.jsx` (depends on T020):
  - `onPlay` calls `loopRef.current?.play()` and then `instRef.current?.setPlaying?.(true)`
  - `onPause` calls `pause()` and then `setPlaying?.(false)`
  - pass `onPlayRequest` to `createModuleContext`, so a paused loop plays and `setPlaying?.(true)` is called
  - do **not** call `setPlaying` from the loop's hidden-tab pause or the reduced-motion start
  - keep the handlers stable (`useCallback`) so the render-audit tests stay green

**Checkpoint**: `cd web-client && npm test` and `npm run test:gpu` are green with the new tests. The fluid simulation is unchanged.

---

## Phase 3: User Story 1 - The server turns streamed audio into spectra (Priority: P1) 🎯 MVP (server)

**Goal**: The `/fft` WebSocket on the Fastify server streams spectra from the user's `fft.c`. `fft.c` is deployed by its own action, and the server deploy points to it. This is the server task, complete.

**Independent Test**: [quickstart.md §2](./quickstart.md) steps 1–8. The 1 kHz tone gives bin 23 in both modes, every binary message is 2052 bytes, there are no leftover processes after any disconnect, a killed child closes the socket with 1011 and the server survives, the 17th client gets 1013, and memory stays flat at 10× real time.

### Tests for User Story 1 (write first; they must fail)

- [X] T022 [P] [US1] Write `server/test/native/fftProgram.test.js` (Node built-ins and `test/helpers/audio.js` only; each test is skipped via `nativeSkip()`). Include every row of [fft-program.md § Tests of the program](./contracts/fft-program.md):
  - 86 frames × 2052 B for 1 s
  - peak bin 23, with a raw magnitude between 0.85×255.75 and 255.75
  - a bin-centre sine reads 255.75 ± 0.5, and silence reads < 1e-3
  - chunked writes give identical output
  - exactly one frame is readable 200 ms after writing 512 samples (flush per frame)
  - exit 0 on EOF, with a trailing partial chunk producing no frame
  - `floor(n/512)` frames for `n` samples
  - `FFT_SIZE`/`HOP_SIZE`/`FRAME_BYTES` imported from `server/src/audio/config.js` equal 1024/512/2052 and match the measured output
- [X] T023 [P] [US1] Write `server/test/audio.units.test.js`:
  - `createReframer(2052, onFrame)`: chunks of 1, 7, 2052, 4103 and 10,000 bytes yield exact frames in order, with remainders kept
  - `loadAudioConfig(env)`: defaults, valid overrides, and invalid `SAMPLE_RATE`/`MAX_CONNECTIONS`/`IDLE_TIMEOUT_MS` throw with a clear message; FFT constants are not read from the environment
  - `isOriginAllowed({ origin, host, allowed })`: no origin is allowed; the same host (with or without a port) is allowed; a listed `CORS_ORIGIN` is allowed; anything else is refused
- [X] T024 [P] [US1] Write `server/test/fft.protocol.test.js` using `buildApp({ logger: false, audio: { fftCommand: process.execPath, fftArgs: [<path to helpers/fakeFft.js>, …flags], maxConnections, idleTimeoutMs } })` and `app.injectWS("/fft?format=pcm", { headers })`:
  - the first message is the `config` JSON with exactly the fields in [fft-websocket.md § config](./contracts/fft-websocket.md) (1024/512/513/2052, `window: "hann"`, `magnitude: "raw"`)
  - sending 10 × 2048-byte chunks yields 2052-byte binary messages with increasing indexes
  - `?format=wav` closes 1008 `bad format`, and `Origin: https://evil.example` closes 1008 `origin not allowed`, with no spawn
  - with `maxConnections: 2`, the third connection closes 1013
  - a 2047-byte message closes 1007
  - a 70,000-byte message closes 1009
  - `idleTimeoutMs: 300` closes 1000 `idle`
  - `--exit-after=3` closes 1011 `analysis stopped`
  - `--stall` produces `{type:"drop",where:"input",bytes}` notices whose bytes sum to everything not written
  - after every case, the live-session count is 0 and every spawned child pid has exited within 1 s
  - `audio.fftCommand` set to a missing path: the server stays up, the connection gets `config` and then 1011
- [X] T025 [P] [US1] Write a unit test of the output-skip path in `server/test/fftSession.unit.test.js` (its own file, per analysis finding I3). Drive `createFftSession` with a fake socket object whose `bufferedAmount` is set above 262,144 for 5 frames and then below. Exactly one `{type:"drop",where:"output",frames:5}` arrives immediately before the next binary message.
- [X] T026 [P] [US1] Add to `server/test/site.test.js`: a plain `GET /fft` (no upgrade) does not return the HTML page (status ≠ 200 or no `text/html`), and `pageFileFor("/fft")` is `null`
- [X] T027 [US1] Write `server/test/native/fftRoute.test.js`, the server task's test plan 2–6 against a listening `buildApp()` on a random port with the real binary (`nativeSkip({ needFfmpeg: true })` where ffmpeg is needed), using Node 22's global `WebSocket`:
  - 2: `pcm` 1 kHz sine streamed in real time (2048-byte chunks every 11.6 ms) gives every binary message 2052 B and peak bin 23
  - 3: `encoded`: generate `test.webm` with `ffmpeg -f lavfi -i "sine=frequency=1000:duration=5" -c:a libopus -f webm` into a temp dir, send it in 4 KB chunks, and the peak is bin 23
  - 4: abrupt client termination leaves `pgrepCount` of the binary and of ffmpeg at 0 within 1 s
  - 5: 10 parallel clients get correct independent spectra, and client 17 (default limit 16) gets 1013
  - 6: `process.kill(childPid, "SIGKILL")` mid-stream closes the socket with 1011, and `/health` still answers
  - also: 60 s at 10× real time keeps `process.memoryUsage().rss` within 10%, with drop notices received (mark this one `{ timeout: 120000 }`)

### Implementation for User Story 1

- [X] T028 [P] [US1] Create `server/src/audio/config.js`:
  - export the constants `FFT_SIZE = 1024`, `HOP_SIZE = 512`, `BINS = 513` and `FRAME_BYTES = 2052`, with a comment that they must equal `N`/`HOP` in `/fft.c`
  - export `MAX_PAYLOAD = 65536` and `MAX_BUFFERED_BYTES = 262144`
  - export `loadAudioConfig(env = process.env)` returning `{ fftBin, ffmpegBin, sampleRate, maxConnections, idleTimeoutMs, allowedOrigins }` per [data-model.md §1.1](./data-model.md), where `fftBin` defaults to `path.resolve(<this dir>, "../../../fft")`, `allowedOrigins` comes from the existing `config.corsOrigins`, and invalid values throw
- [X] T029 [P] [US1] Create `server/src/audio/reframer.js`: `createReframer(frameBytes, onFrame)` → `push(chunk)`, which keeps a pending `Buffer` and calls `onFrame(subarray)` for each whole frame
- [X] T030 [P] [US1] Create `server/src/audio/origin.js`: `isOriginAllowed({ origin, host, allowed })` per [research R6](./research.md#r6-limits-and-admission-control-on-fft)
- [X] T031 [US1] Create `server/src/audio/fftSession.js`: `createFftSession({ socket, format, config, fftCommand, fftArgs = [], ffmpegCommand, log, onCleanup })` (depends on T028, T029). Per [fft-websocket.md](./contracts/fft-websocket.md) and research R4/R5, it must:
  - spawn the analysis program with `stdio: ["pipe","pipe","inherit"]` and **no arguments** for the real binary
  - in `encoded` mode, also spawn ffmpeg with the server task's arguments (`-ar config.sampleRate`), and pipe `ffmpeg.stdout` into `fft.stdin`
  - send the `config` text message first
  - on binary input: in `pcm` mode, check `length % 4` (else close 1007); if `sink.writableNeedDrain`, drop and send a `drop/input` notice; otherwise write
  - ignore text input
  - reframe stdout, and send each frame only when `readyState === 1`, counting skipped frames while `bufferedAmount > MAX_BUFFERED_BYTES` and sending a `drop/output` notice before the next frame actually sent
  - run an idle timer, reset on each binary message, that closes 1000 `idle`
  - attach `error` listeners to every child stdin/stdout
  - run one idempotent `cleanup(code, reason)`: end the sink, SIGTERM both children, SIGKILL after 1 s, close the socket with the right code (1011 on an unexpected child exit or error), and call `onCleanup` exactly once
- [X] T032 [US1] Create `server/src/routes/fft.js` (depends on T030, T031): a Fastify plugin `fftRoutes(app, { audio })` with `app.get("/fft", { websocket: true }, (socket, req) => …)`. It must:
  - parse `format` (default `pcm`), then check the origin (`req.headers.origin` against `req.headers.host`), then the connection cap, closing 1008/1008/1013 before any spawn
  - keep a `Set` of live sessions and an `active` count
  - add an `onClose` hook that cleans every session
  - at registration, log a warning if `audio.fftBin` is not an executable file
- [X] T033 [US1] Update `server/src/app.js` (depends on T032):
  - accept an `audio` option in `buildApp` (merged over `loadAudioConfig()`; test-only fields `fftCommand`, `fftArgs`, `ffmpegCommand`)
  - register `@fastify/websocket` with `{ options: { maxPayload: MAX_PAYLOAD } }` **before** every other route, then `fftRoutes` with that audio config
- [X] T034 [P] [US1] Update `server/src/routes/site.js`: change `NOT_PAGES` to `/^\/(api(\/|$)|health$|mcp$|fft$)/`
- [X] T035 [P] [US1] Create the manual scripts in `server/test/manual/` (not `*.test.js`, so `npm test` skips them), used by [quickstart.md §2](./quickstart.md); each prints `config`, frame sizes and the peak bin:
  - `pcmTone.js`: streams a real-time 1 kHz sine to `ws://127.0.0.1:3000/fft?format=pcm`; flags `--speed N`, `--seconds N`, and `--latency` (click every 500 ms; prints the time from sending the chunk that completes the click's window to receiving that frame)
  - `encodedFile.js <file>`: sends a file in 4 KB chunks with `?format=encoded`
  - `crowd.js <n>`: opens `n` clients and reports each one's close code
- [X] T036 [US1] Create `.github/workflows/deploy-fft.yml` exactly per [fft-program.md § The deploy action](./contracts/fft-program.md):
  - triggers: `push` to `main` on `fft.c` and the workflow file, and `workflow_dispatch`; concurrency `deploy-fft`
  - on the runner: `apt-get install -y libfftw3-dev ffmpeg`, build `fft`, then `FFT_BIN=$PWD/fft REQUIRE_NATIVE=1 node --test server/test/native/fftProgram.test.js` (Node 22 via `actions/setup-node`)
  - the same SSH set-up as `deploy-server.yml`
  - on the instance: install `build-essential`/`libfftw3-dev` if missing (`dpkg -s`), `mkdir -p /var/www/brain-harness/fft`, upload `fft.c.new` over stdin, compile `fft.new`, and check that `head -c 176400 /dev/zero | ./fft.new | wc -c` prints `176472` with exit 0
  - then `cp fft fft.prev` (if present), `mv -f fft.new fft`, `mv -f fft.c.new fft.c`; on any failure remove the `.new` files and fail
  - finally print `sha256sum fft fft.c`
- [X] T037 [US1] Update `.github/workflows/deploy-server.yml`:
  - "Install and test": `sudo apt-get install -y libfftw3-dev ffmpeg`, build a throwaway binary (`cc … -o "$RUNNER_TEMP/fft" fft.c …`), then `FFT_BIN="$RUNNER_TEMP/fft" REQUIRE_NATIVE=1 npm test`
  - "Write server .env": add `FFT_BIN=/var/www/brain-harness/fft/fft`
  - "Install dependencies and restart": `dpkg -s ffmpeg >/dev/null 2>&1 || sudo apt-get install -y ffmpeg` before `npm ci`
  - never compile on the instance, and never touch `/var/www/brain-harness/fft`
  - keep the `paths` filter as is (`fft.c` is not in it)
- [X] T038 [P] [US1] Update `deploy/setup-ec2.sh`:
  - install `ffmpeg` alongside nginx and rsync
  - `sudo mkdir -p "$APP_DIR/fft"` with `ubuntu` ownership, next to `server` and `web-client`
  - end with "Now run the Deploy FFT, Deploy server and Deploy web client workflows."
- [X] T039 [P] [US1] Update `deploy/nginx-brain-harness.conf`: add `location = /fft { proxy_pass http://127.0.0.1:3000; proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; proxy_buffering off; proxy_read_timeout 120s; proxy_send_timeout 120s; }` with a comment pointing to research R7
- [ ] T040 [US1] Validate US1 locally and in production, recording the results in `specs/006-sync-audio-visual/measurements.md`:
  - locally: `npm run build:fft`, then `cd server && REQUIRE_NATIVE=1 npm test` passes; run [quickstart.md §2](./quickstart.md) steps 1–8 and write down the measured latency (median, p95) and the first-spectrum time (FFTW_MEASURE planning) for the PR
  - in production: run "Deploy FFT" once, then the server deploy, then `wscat` against `wss://visualization-playground.space/fft?format=pcm` ([quickstart.md §9](./quickstart.md))
  - *Still valid after the 2026-12-12 revision: `/fft` is kept for other clients. The local and production steps are now in [quickstart.md §8–§9](./quickstart.md).*

**Checkpoint**: US1 is complete. Any client can use `/fft`, and the program is deployed only by its own action.

---

## Phase 4: User Story 2 - Play a track and watch the fluid move with it (Priority: P1) 🎯 MVP (studio)

**Goal**: A new first catalog section, "Sync Audio Visual", with the "Audio-reactive fluid". An audio file plays in the page, its PCM is analysed by the server, and the fluid moves in sync with the sound.

**Independent Test**: [quickstart.md §3](./quickstart.md) rows 1–10 and 13, and §4 (click-track sync, median |offset| ≤ 50 ms after the first 2 s).

### Tests for User Story 2 (write first; they must fail)

- [X] T041 [P] [US2] Write `web-client/src/__tests__/studio/audioFluid/mapping.test.js` per [audio-fluid-module.md §5](./contracts/audio-fluid-module.md):
  - silence gives `[]`
  - an onset frame gives 3 surge splats in the lower half (`y < 0.5`) with `radiusScale` 1.8, and none on the next step
  - each of `bassPush`/`midSwirl`/`trebleSparkle` at 0 removes its splats
  - never more than 12 splats (all knobs 2, all levels 1)
  - `sensitivity: "auto"` makes a −30 dB copy of a sequence give the same splat count after 2 s (120 steps)
  - `colorFrom: "brightness"` moves along the palette with the centroid (100 Hz → t=0, 8 kHz → t=1)
  - `gain = (0.4 + 1.6·power)·strength`
  - determinism with the same seed
- [X] T042 [P] [US2] Write `web-client/src/__tests__/studio/audioFluid/demo.test.js`: `demoFrame(step, seed)` is deterministic; there is an onset exactly every 45 steps; levels stay in 0–1; the timestamp is `step/60`
- [X] T043 [P] [US2] Write `web-client/src/__tests__/studio/audio/audioSession.test.js` (file path) with `audioStubs.js`:
  - start order per [audio-client.md § audioSession.js](./contracts/audio-client.md): context, then worklet, then `canplay`, then `/fft` `config`, then graph, then `audio.play()`; `play` is never called before `config`
  - batches resample to 512-sample chunks, and `samplesSent` advances by 512 per send
  - spectra become feature frames with timestamps `f·512/44100`
  - `takeDue(now)` releases frames at `centre + D` (`D` 0.25 s); a `DelayNode` sits on the heard path, and a `D` rise ramps over 0.3 s
  - `pause()` pauses `<audio>` and `play()` resumes
  - `ended` → `stopped` with `reason: "ended"` after 0.5 s
  - `stop()` revokes the object URL, disconnects the nodes, closes the context and the socket, and is idempotent
  - server close 1011 while playing → `<audio>` paused, `failed("lost")`; `retry()` reconnects and continues from the saved `currentTime` (timestamps offset by it)
  - an idle close (1000 `idle`) while paused reconnects silently on `play()`
- [X] T044 [P] [US2] Write `web-client/src/__tests__/studio/audioFluid/instance.test.js` with a fake fluid (records `inject`, `step`, `render`, `reset`, `update`, `pointer`, `destroy`) and a fake session factory, using `createAudioFluidInstance` from `instance.js`:
  - with no source, `step()` injects demo splats at 40% strength
  - with a playing session, `step()` calls `takeDue` once per animation frame (a second `step()` in the same frame gets no frames) and injects `mapping.step` splats before `fluid.step()`
  - the `file` action creates a hidden `<input type=file accept="audio/*">`, clicks it, starts a file session with the picked file, and calls `ctx.requestPlay()`
  - `stop` stops the session and the demo returns
  - `clear` calls the fluid's clear
  - `setPlaying(false/true)` calls `session.pause()`/`play()`
  - keys `f`, `s` and `c` run their actions and return `true`; other pointer events go to the fluid
  - `destroy()` stops the session and removes the input
  - `reportStats` is called at most 4 times per second with the fields in [data-model.md §3.5](./data-model.md)
- [X] T045 [P] [US2] Update the catalog tests in `web-client/src/__tests__/studio/studio.test.jsx` and `web-client/src/__tests__/openGraph.test.js`:
  - in `web-client/src/__tests__/studio/studio.test.jsx`, change the expected card and thumbnail counts from 24 to 25, and add a test that the first category chip after "All" and the first catalog section heading are "Sync Audio Visual", above "Simulation and emergence"
  - in `web-client/src/__tests__/openGraph.test.js`, change `toHaveLength(24)` to `25`
- [X] T046 [P] [US2] Write `web-client/src/__tests__/gpu/audioFluid.gpu.test.js` (written; not run locally: Chromium lacks system libraries here, so it runs in CI gpu-tests.yml) per [audio-fluid-module.md §8](./contracts/audio-fluid-module.md), creating the module with a stub session yielding 120 fixture feature frames:
  - lower-half dye ×3 after the onset compared with silence
  - total dye below 20% of its peak after 4 s of silent frames at the default `densityDissipation`
  - no NaN or infinite value in any field after 600 steps with every knob at its maximum and full-level input

### Implementation for User Story 2

- [X] T047 [P] [US2] Implement `web-client/src/studio/visualizations/audioFluid/mapping.js`: `createMapping()` → `{ step(frames, values, rng, { strength = 1, colorAt, strokeColor }), reset() }`. Implement exactly [audio-fluid-module.md §5](./contracts/audio-fluid-module.md) and research R13, with `MappingState` as in [data-model.md §3.4](./data-model.md). Pure; randomness only from `rng`.
- [X] T048 [P] [US2] Implement `web-client/src/studio/visualizations/audioFluid/demo.js`: `demoFrame(stepIndex, seed)` per [audio-fluid-module.md §6](./contracts/audio-fluid-module.md), returning a `FeatureFrame` (spectrum: 32 values derived from bass/mid/treble)
- [X] T049 [US2] Implement `web-client/src/studio/audio/audioSession.js` (core + file source; depends on T014–T018). `createAudioSession({ kind, file, onState, deps })` must:
  - follow the start order and graph in [audio-client.md](./contracts/audio-client.md); load the worklet with `audioWorklet.addModule(new URL("./capture.worklet.js", import.meta.url))`
  - resample batches to 44100 and send 512-sample chunks via `connectFft`
  - turn spectra into features with `createFeatureExtractor`, timestamped with `createSyncClock` (`mode: "file"`), and handle drop notices
  - put a `DelayNode` (max 1.0 s) and a `GainNode` on the heard path, ramping on `onDelayChange`
  - expose `takeDue(now = ctx.getOutputTimestamp?.().contextTime ?? ctx.currentTime − ctx.outputLatency)`, `pause`, `play` (reconnecting after an `idle` close), `stop`, `retry`, `state`
  - handle `ended` and the `lost` path
  - track states per [data-model.md §2.3](./data-model.md)
- [X] T050 [US2] Implement `web-client/src/studio/visualizations/audioFluid/instance.js`: `createAudioFluidInstance({ canvas, config, ctx, fluid, createSession })` per [audio-fluid-module.md §4](./contracts/audio-fluid-module.md), delegating to the fluid and wiring mapping, demo, session, the actions `mic`/`file`/`stop`/`download` (implemented in full here, so no placeholder buttons ship; Clear is not offered because the studio allows at most 4 actions — analysis finding U1), keys, `setPlaying` and the throttled readout (depends on T047–T049)
- [X] T051 [US2] Create `web-client/src/studio/visualizations/audioFluid/index.js` per [audio-fluid-module.md §2](./contracts/audio-fluid-module.md) (depends on T019, T050):
  - `id: "audio-fluid"`, a plain-language `howItWorks`, the flags, `actions` ([data-model.md §3.3](./data-model.md)), `knobs` ([data-model.md §3.1](./data-model.md)), `presets` ([data-model.md §3.2](./data-model.md)), `sweep`, `thumbnail: { steps: 180 }`, and `quality` levers from `fluid/kernel.js` `levelValues`
  - `create()` opens the GPU like the fluid; when there is no GPU, it returns the fluid's unsupported instance; otherwise `createFluidInstance(…, { opening: false })` wrapped by `createAudioFluidInstance` with `createAudioSession` as the factory
  - fixed fluid values: `pressureIterations: 20`, `pressure: 0.8`, `splatForce: 6000`
- [X] T052 [US2] Update `web-client/src/studio/catalog.js`:
  - insert `{ id: "sync-audio-visual", name: "Sync Audio Visual" }` as the **first** element of `CATEGORIES`
  - add `e("audio-fluid", "Audio-reactive fluid", "sync-audio-visual", "♫", "Play a song or use your microphone: the server analyses the sound with FFTW and the fluid moves to the bass, mid and treble.", () => import("./visualizations/audioFluid/index.js"))` as the first `CATALOG` entry
  - note: `thumbnailFiles.test.js` fails until T053 is done
- [X] T053 [US2] *(Done: the picture was committed in `432dc8b`.)* Make `web-client/public/thumbs/audio-fluid.webp` (320×240, ≤ 30 KB): run `npm run dev`, open `http://localhost:5173/studio/__thumbnails`, check the demonstration-pulse picture, and press Save. Then `npm test` is green, including `thumbnailFiles.test.js`, `modules.contract.test.js`, `sweep.contract.test.js`, `quality.catalog.test.js` and `savedReplay.test.js` for the new module.
- ~~T054 [US2] Validate with the server from US1 running: quickstart §3 rows 1–10 and 13, then the §4 sync measurement (median offset ≤ 50 ms after 2 s, also with 150 ms added round trip). Record the results in measurements.md. Run `npm run build && npm run preview` and confirm the worklet asset loads in the production build (research R9).~~ **Superseded 2026-12-12**: the studio offers no file source (spec Story 2 note) and no longer uses the server. The production-build worklet check moved to T117, and latency is measured in T117 (CPU engine) and T124 (GLSL engine).

**Checkpoint**: The new section is live. Playing a file drives the fluid in sync. US1 and US2 together are the MVP.

---

## Phase 5: User Story 3 - React to the room through the microphone (Priority: P2)

**Goal**: The "Microphone" action captures live sound (with browser voice processing off) and drives the fluid with no playback and no delay.

**Independent Test**: [quickstart.md §3](./quickstart.md) rows 11–12, and the §6 fake-device run. A clap gives a surge, the readout latency is < 200 ms, and the microphone indicator turns off on Stop or on leaving.

### Tests for User Story 3 (write first; they must fail)

- [X] T055 [P] [US3] Extend `web-client/src/__tests__/studio/audio/audioSession.test.js` with the `kind: "mic"` cases:
  - `getUserMedia` is called with `{ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }`
  - the source connects to the worklet only, never to the destination or a `DelayNode`
  - the clock is in `mode: "mic"`, so frames are due on arrival
  - `latencyMs` is reported in `onState` info
  - `pause()` calls `ctx.suspend()` and sends nothing while suspended; `play()` resumes
  - `stop()` calls `stop()` on every track
  - `!isSecureContext` gives `failed("mic-insecure")` without calling `getUserMedia`
  - `NotAllowedError` gives `mic-denied`, and `NotFoundError`/`OverconstrainedError` give `mic-missing`
- [X] T056 [P] [US3] Extend `web-client/src/__tests__/studio/audioFluid/instance.test.js`: the `mic` action (and key `m`) stops any file session, starts a mic session and calls `ctx.requestPlay()`; the readout shows `latencyMs` instead of `syncDelayMs`

### Implementation for User Story 3

- [X] T057 [US3] Add the microphone source to `web-client/src/studio/audio/audioSession.js`: the constraints above, a secure-context check, `MediaStreamAudioSourceNode` → worklet only, `createSyncClock({ mode: "mic" })`, pause/play via `ctx.suspend()`/`resume()`, stopping tracks on stop, and the error-code mapping (`mic-insecure`, `mic-denied`, `mic-missing`)
- [X] T058 [US3] Replace the US2 placeholder for the `mic` action in `web-client/src/studio/visualizations/audioFluid/instance.js` with real mic session start/stop and the `latencyMs` readout
- ~~T059 [US3] Validate: quickstart §3 rows 11–12 on desktop Chrome and a phone over https, plus §6 (Chrome fake capture device with `click.wav`). Record the p95 latency in measurements.md (SC-004: < 200 ms).~~ **Superseded 2026-12-12**: SC-004 is now under 100 ms with no server, validated by T117 (CPU engine) and T124 (GLSL engine).

**Checkpoint**: Microphone and file both work, and each passes its own validation.

---

## Phase 6: User Story 4 - Shape how the fluid answers the sound (Priority: P2)

**Goal**: The settings and presets visibly shape the reaction, live, without restarting the sound or the fluid. The settings round-trip through share links and saved items with no audio in them.

**Independent Test**: [quickstart.md §3](./quickstart.md) rows 7–8 and 13. Each of Bass push, Mid swirl and Treble sparkle at 0 removes its motion. The presets Club, Ambient, Voice and Sparkle look clearly different. A share link restores the settings.

### Tests for User Story 4 (write first; they must fail)

- [X] T060 [P] [US4] Extend `web-client/src/__tests__/studio/audioFluid/instance.test.js`: `update(cfg, ["bassPush"])` (and every other knob key) changes the next `mapping.step` output without calling `session.stop`, `fluid.reset` or creating a new session; `update(cfg, ["quality"])` reaches `fluid.update`
- [X] T061 [P] [US4] Write `web-client/src/__tests__/studio/audioFluid/config.test.js`:
  - the module's knob keys, ranges and defaults equal [data-model.md §3.1](./data-model.md)
  - the presets equal §3.2, and each changes at least 3 values
  - `encodeConfig` of a config for `audio-fluid` contains only knob values and seed (no audio, file name or feature data), and `decodeConfig` restores it exactly (FR-029)

### Implementation for User Story 4

- [X] T062 [US4] Make `update()` in `web-client/src/studio/visualizations/audioFluid/instance.js` pass every knob change live to the mapping (Sensitivity, Smoothing, Color from and the three pushes) and to the fluid (Curl, both dissipations, Splat radius, palette, quality), without touching the session
- ~~T063 [US4] Tune by ear, on three contrasting tracks, the defaults and presets in `audioFluid/index.js` and the mapping constants in `mapping.js`, keeping them within the contract's ranges.~~ **Superseded after testing (before 2026-12-12)**: the visualization offers only the palette and no presets (spec FR-022), and the mapping uses its fixed defaults.

**Checkpoint**: All settings work live, and the presets are distinct.

---

## Phase 7: User Story 5 - Clear messages when something is missing (Priority: P2)

**Goal**: Every failure in spec Story 5 shows its own plain message, with "Try again" where retrying helps. The picture is never left frozen or unexplained, and the rest of the studio is unaffected.

**Independent Test**: [quickstart.md §5](./quickstart.md): server stopped, server busy, analysis killed mid-track, `?gpu=off`, a bad file, the mic denied, and other visualizations with the server stopped.

### Tests for User Story 5 (write first; they must fail)

- [X] T064 [P] [US5] Write `web-client/src/__tests__/studio/audio/messages.test.js`: `messageFor(code)` returns the exact texts in [audio-client.md § Failure codes](./contracts/audio-client.md), with `retry: true` for `mic-denied`, `mic-missing`, `unreachable`, `busy` and `lost`, and `false` otherwise
- [X] T065 [P] [US5] Extend `web-client/src/__tests__/studio/audio/audioSession.test.js`:
  - `addModule` rejecting, or no `AudioWorkletNode`, gives `unsupported`
  - an `<audio>` `error`, or no `canplay` within 5 s (fake timers), gives `undecodable`, with nothing sent
  - a file ending before 1024 samples were sent gives `too-short`
  - connection failure before `config` gives `unreachable`, and `audio.play` is never called
  - 1013 gives `busy`
- [X] T066 [P] [US5] Extend `web-client/src/__tests__/studio/audioFluid/instance.test.js`:
  - each failure calls `ctx.showMessage({ text, actionLabel: "Try again", onAction })` (or no action for non-retryable codes); `onAction` calls `session.retry()` and clears the message on success
  - a `drop` notice calls `ctx.reportNotice` with the skipped-audio note at most once per 10 s
  - with `AudioWorkletNode` undefined at creation, the `unsupported` message is shown, the demo still runs, and `mic`/`file` show it again

### Implementation for User Story 5

- [X] T067 [P] [US5] Create `web-client/src/studio/audio/messages.js`: `messageFor(code)` → `{ text, retry }` for every code in [audio-client.md](./contracts/audio-client.md)
- [X] T068 [US5] Complete the failure paths in `web-client/src/studio/audio/audioSession.js`: `unsupported`, `undecodable` (5 s `canplay` timeout), `too-short`, `unreachable`, `busy`, `refused` and `lost`, each moving to `failed` with `info.error = { code, message }`, releasing resources except what `retry()` needs
- [X] T069 [US5] Wire the failures in `web-client/src/studio/visualizations/audioFluid/instance.js`:
  - `onState("failed")` → `ctx.showMessage` with "Try again" → `session.retry()`
  - `ctx.clearMessage()` when playing again
  - the throttled drop-notice `ctx.reportNotice`
  - the creation-time `unsupported` check
- ~~T070 [US5] Validate quickstart §5 row by row, confirm each message appears within 3 s (SC-009), and record the results in measurements.md~~ **Superseded 2026-12-12**: the server failures no longer apply to the studio (spec Story 5 note). The remaining cases are validated by T117 (microphone denied, `?gpu=off`) and T151 (the dunes' WebGL 2 message).

**Checkpoint**: Every failure explains itself, and other visualizations keep working with the server down.

---

## Phase 8: User Story 6 - Take the processed data away (Priority: P3)

**Goal**: The session's feature frames are kept in the browser (20 min ring buffer, < 20 MB), and "Download data" exports them as JSON in the request's format.

**Independent Test**: Play the 1 kHz tone file and press "Download data". `sampleRate` is 44100, `fftSize` 1024 and `hopSize` 512; timestamps step by 0.011610 s; `mid` is near 1 and `bass` and `treble` near 0 ([feature-dataset.md](./contracts/feature-dataset.md)).

### Tests for User Story 6 (write first; they must fail)

- [X] T071 [P] [US6] Write `web-client/src/__tests__/studio/audio/featureStore.test.js` per [feature-dataset.md § Tests](./contracts/feature-dataset.md):
  - `toJSON()` of 3 known frames equals a fixture byte for byte (key order and rounding included)
  - capacity + 10 rows keeps `size()` at capacity, `droppedFromStart` = 10, and the first exported timestamp is row 11's
  - `latestAtOrBefore(t)` handles exact, between-row, before-first and after-last times
  - the exported JSON parses, with 8 in-range fields per frame
- [X] T072 [P] [US6] Extend `web-client/src/__tests__/studio/audioFluid/instance.test.js`:
  - `download` with an empty store calls `ctx.reportNotice("No data yet: play a file or use the microphone first.")` and does not download
  - with data, it calls `downloadBlob` (mocked `core/exportFile.js`) with `application/json` and a filename matching `sync-audio-visual-<slug>-<YYYYMMDD-HHMMSS>.json`
  - key `d` triggers it

### Implementation for User Story 6

- [X] T073 [P] [US6] Implement `web-client/src/studio/audio/featureStore.js`: `createFeatureStore({ sampleRate, fftSize, hopSize, source, startedAt, capacity = 103360 })` with column-wise typed arrays (39 floats per row), and `append`, `size`, `latestAtOrBefore`, `droppedFromStart`, `toJSON()` (exact key order and rounding in [feature-dataset.md § Export format](./contracts/feature-dataset.md)) and `clear`
- [X] T074 [US6] In `web-client/src/studio/audio/audioSession.js`, create a `FeatureStore` per session and append every feature frame; expose it as `session.store`
- [X] T075 [US6] Replace the US2 placeholder for the `download` action in `web-client/src/studio/visualizations/audioFluid/instance.js`: use `downloadBlob`, `slugify` and `fileStamp` from `web-client/src/studio/core/exportFile.js`, with the store of the current session (or the last stopped one)
- ~~T076 [US6] Validate per this phase's Independent Test using the quickstart's 1 kHz `ffmpeg` command written to a `.wav` file; also check memory at a 20-minute mic session (store < 20 MB, SC-010).~~ **Superseded 2026-12-12** by T157: the same checks through the microphone, including the new `engine` field.

**Checkpoint**: All six stories work independently.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T077 [P] Update `README.md`:
  - 25 visualizations, with the "Sync Audio Visual" section
  - prerequisites (`build-essential libfftw3-dev ffmpeg`, `npm run build:fft`)
  - the `/fft` endpoint in the Endpoints table
  - `fft.c` at the root, deployed only by "Deploy FFT"
- [X] T078 [P] Update `docs/deploy.md`:
  - the "Deploy FFT" workflow (triggers, what it checks, run it once on a new instance, `fft.prev` rollback)
  - `FFT_BIN` in `.env`
  - the nginx `/fft` block
  - ffmpeg on the instance
- [X] T079 [P] Update `docs/adding-a-visualization.md`: document the optional `instance.setPlaying(playing)` hook and `ctx.requestPlay()` ([audio-fluid-module.md §7](./contracts/audio-fluid-module.md))
- ~~T080 Run the full suites in `server/` and `web-client/` and fix any failure.~~ **Superseded 2026-12-12** by T155.
- ~~T081 Check the browser matrix, with the fluid frame rate while reacting (SC-007).~~ **Superseded 2026-12-12** by T156.
- ~~T082 Run the first-try check (SC-008) with a song.~~ **Superseded 2026-12-12** by T158, which uses voice, because the studio is microphone-only.
- ~~T083 Run the deployed-site checks, then update the stale note 2 in `checklists/requirements.md`.~~ **Superseded 2026-12-12** by T159. The checklist's note 4, added during the 2026-12-12 planning, already marks note 2 as superseded.

---

# Revision of 2026-12-12: the analysis in the browser, and the dunes

## Phase 10: Foundational for the revision — WebGL 2 in the shared GPU toolkit

**Purpose**: The toolkit additions that the GLSL engine (US7 Part B) and the dunes (US8) build on ([gpu-toolkit-webgl2.md](./contracts/gpu-toolkit-webgl2.md), research R25). The revision adds no dependency and no setting, so Phase 1 still holds and there is no new setup phase.

**⚠️ Blocks**: US7 Part B (T118–T124) and all of US8. US7 Part A (T090–T117) does not need this phase and can run in parallel with it.

### Tests (write first; they must fail)

- [X] T084 [P] Extend `web-client/src/__tests__/gpu/toolkit.gpu.test.js` per [gpu-toolkit-webgl2.md § Tests](./contracts/gpu-toolkit-webgl2.md):
  - `program(name, src, { glsl: 300 })`: a fragment shader writing `vec4(float(x), float(y), 1.0, 0.0)` for the `texelFetch` coordinates `(x, y)` into an 8 × 4 `rgba32f` target reads back exactly with `readback()`
  - `transformFeedback: { varyings: ["vOut"], mode: "interleaved" }`: a program writing `float(gl_VertexID) * 2.0` for 64 points into `gpu.buffer(new Float32Array(64), { dynamic: true })` gives those values through `getBufferSubData`
  - `uniformBlocks: { Frame: 0 }`: a shader reading a `vec4` from `uniform Frame { vec4 v; }`, with the buffer bound by `bindBufferBase(UNIFORM_BUFFER, 0, …)`, writes that value, both before and after `loseContext()`/`restoreContext()`
  - `useProgram(prog, { uTex: target })` returns the `WebGLProgram`, makes it current and binds `target` to unit 0; while the context is lost it returns null
  - `draw(…, { blend: "under" })` of premultiplied `(0.5, 0, 0, 0.5)` over a destination of `(0, 0.25, 0, 0.5)` gives `(0.25, 0.25, 0, 0.75)` within 1/255
  - `readbackAsync(target)` gives the same values as `readback(target)` within a few animation frames (at most 10, `requestAnimationFrame` between polls), and `poll()` returns null rather than blocking while the fence has not signalled
  - after `WEBGL_lose_context.loseContext()`, an open handle's `poll()` returns null and `handle.lost` is true; after `restoreContext()`, a new handle works
  - with `globalThis.__VIZ_GL_VERSION__ = 1` (and `resetProbeCache()`): `caps.webgl2` is false, and both `program(…, { glsl: 300 })` and `readbackAsync` throw an error containing `needs WebGL 2`
  - state rules: bind a vertex array, enable `RASTERIZER_DISCARD`, run a transform feedback draw, apply the restore rules of §5, and a plain `draw()` of a known full-screen pass then gives the same pixels as before
- [X] T085 [P] Extend `web-client/src/__tests__/gpu/probe.gpu.test.js`:
  - log `webgl2`, `floatTarget`, `halfFloatTarget` and `gl.getParameter(gl.MAX_TRANSFORM_FEEDBACK_INTERLEAVED_COMPONENTS)`, so CI keeps a record
  - fail when `probeGpu().webgl2` or `floatTarget` is false, or when the interleaved limit is under 5 (the dunes' particle state is 5 floats)

### Implementation

- [X] T086 [P] In `web-client/src/studio/visualizations/_shared/gpu/context.js`, add `webgl2: version === 2` to `capsOf()`, and `webgl2: false` to the result `probeGpu()` returns when there is no WebGL. `openGpu(canvas, { need: ["webgl2"] })` then works through the existing `need.every(…)` rule.
- [X] T087 In `web-client/src/studio/visualizations/_shared/gpu/program.js` (depends on T086):
  - export `DEFAULT_VERTEX_300` (`in vec2 aPosition; out vec2 vUv; void main() { vUv = aPosition * 0.5 + 0.5; gl_Position = vec4(aPosition, 0.0, 1.0); }`)
  - `program(name, fragment, { glsl = 100, vertex, attributes, transformFeedback, uniformBlocks })`. With `glsl: 300`:
    - the default vertex shader is `DEFAULT_VERTEX_300`
    - `prefix()` emits `#version 300 es`, `precision highp float;`, `precision highp int;` and `precision highp sampler2D;` for both stages, and never `MANUAL_FILTER`
    - with `glsl: 100` (the default), output stays byte-identical to today
  - `transformFeedback: { varyings, mode }` calls `gl.transformFeedbackVaryings(program, varyings, mode === "separate" ? gl.SEPARATE_ATTRIBS : gl.INTERLEAVED_ATTRIBS)` before `linkProgram`. It throws with `glsl: 100`.
  - `uniformBlocks: { name: binding }` calls `gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, name), binding)` after every link, including the rebuild after a restore. An index of `gl.INVALID_INDEX` is skipped.
  - `program(…, { glsl: 300 })` on a WebGL 1 context throws `Program "<name>" needs WebGL 2 (glsl: 300).` immediately
  - export a `useProgram(rec, uniforms)` from `createPrograms`: it does what `draw()` does before drawing (`use(rec)`, then `setUniforms(rec, uniforms)`), and returns `rec.program`, or null while the context is lost or disposed
- [X] T088 [P] In `web-client/src/studio/visualizations/_shared/gpu/draw.js`, add `options.blend === "under"` → `gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ONE_MINUS_DST_ALPHA, gl.ONE)`. The other modes are unchanged.
- [X] T089 In `web-client/src/studio/visualizations/_shared/gpu/index.js` (depends on T086, T087), add to the object `createGpu` returns, per [gpu-toolkit-webgl2.md §4–§5](./contracts/gpu-toolkit-webgl2.md):
  - `useProgram(prog, uniforms)`, delegating to `programs.useProgram`, with every target in `uniforms` built first, as `draw()` does
  - `readbackAsync(target, region)`:
    - it uses a per-context pool of `PIXEL_PACK_BUFFER`s keyed by byte size, rebuilt lazily after a restore (a generation check, as in `targets.js`)
    - on creation: bind the target's framebuffer, call `readPixels(x, y, w, h, gl.RGBA, target.info.readType, 0)` into the buffer, unbind `PIXEL_PACK_BUFFER`, then `fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)` and `gl.flush()`
    - `poll()`: when `getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED`, copy into a new `target.info.Array(w·h·4)` with `getBufferSubData`, delete the fence, return the buffer to the pool and return the array; otherwise return null
    - open handles are tracked: `onContextLost` marks them `lost = true`, and their `poll()` returns null for good
    - `cancel()` deletes the fence and returns the buffer to the pool
    - on WebGL 1 it throws `Asynchronous read-back needs WebGL 2.`
  - re-export `DEFAULT_VERTEX_300` from `index.js`

**Checkpoint**: `npm test` and `npm run test:gpu` in `web-client/` are green, and every existing module's tests are unchanged.

---

## Phase 11: User Story 7 - The browser analyses the voice itself, on the graphics card (Priority: P1) 🎯 MVP (revision)

**Goal**: The studio stops using `/fft`. It cuts the microphone's 44.1 kHz stream into `fft.c`'s windows and analyses them in the browser, in order: with the GLSL engine on the visualization's own WebGL 2 context when it can, and with the CPU engine otherwise. The fluid behaves as before, and the readout names the engine.

**Independent Test**: [quickstart.md §1–§3 and §5](./quickstart.md).
- The parity tests pass for both engines (SC-012).
- With the server stopped, the fluid moves with the voice, the Analysis panel names the engine, and no `/fft` connection is made (SC-016).
- `?fft=cpu`, a lost context, a hidden tab and forced WebGL 1 each keep the analysis going without gaps.

This phase has two parts:
- **Part A (T090–T117)** builds the CPU engine and the server-free studio. It does not need Phase 10, and it is the revision's MVP.
- **Part B (T118–T124)** adds the GLSL engine, and needs Phase 10.

### Part A — tests (write first; they must fail)

- [X] T090 [P] [US7] Write `web-client/src/__tests__/studio/audio/framer.test.js` per [audio-analysis.md § framer.js](./contracts/audio-analysis.md):
  - the first window is 512 zeros followed by input samples 0–511, with `index` 0 and `endSample` 512
  - `n` samples give `floor(n / 512)` windows, with consecutive indexes from 0
  - pushing 1, 3, 7 or 4,096 samples at a time gives windows identical to a single push of the whole input
  - each window's `samples` is its own copy: changing it does not change later windows
  - `reset()` returns to zeros and index 0
- [X] T091 [P] [US7] Write `web-client/src/__tests__/studio/audio/fftCpu.test.js` per [audio-analysis.md § fftCpu.js and § Parity](./contracts/audio-analysis.md):
  - **fixture parity**:
    - read `fs.readFileSync(new URL("../../fixtures/fftc-parity.f32", import.meta.url))`, and check that its SHA-256 (`node:crypto`) equals `sha256` in `fftc-parity.json`
    - frame `paritySignal()` with `createFramer`, and check all 86 frames × 513 bins within `1e-3 + 1e-4·|ref|`
  - known answers:
    - a 1 kHz full-scale sine peaks at bin 23, with a raw value in [0.85 × 255.75, 255.75]
    - a 990.5 Hz sine reads 255.75 ± 0.5 at bin 23
    - silence stays under 1e-3 everywhere
    - a constant 1.0 gives 511.5 at bin 0
    - the same input gives the same output
  - `ANALYSIS` from `analysis/config.js` matches `fft.c`: read `new URL("../../../../../fft.c", import.meta.url)` and find `#define N 1024` and `#define HOP 512`; `ANALYSIS.bins` is 513
  - `windowTable(1024)` starts and ends at 0, and sums to 511.5 ± 1e-9
- [X] T092 [P] [US7] Extend `web-client/src/__tests__/studio/audio/features.test.js` with the parity row of [feature-dataset.md § Known answers](./contracts/feature-dataset.md):
  - run one `createFeatureExtractor(ANALYSIS)` over the fixture's 86 spectra, and a second one over the CPU engine's spectra of `paritySignal()`
  - levels (`bass`, `mid`, `treble`, `power`, `voice` and all 32 bands) agree within 0.001, `centroid` within 1 Hz, and `onset`, `voiceActive` and `voiceOnset` are identical on every frame
  - the fixture's features include at least one `voiceActive`, one `voiceOnset` and one `onset` frame, so the flags are really exercised (the room tone and voiced segments of `paritySignal()` exist for this)
- [X] T093 [P] [US7] Create the test helper `web-client/src/__tests__/helpers/fakeGpuFft.js`: `fakeGpuFft({ compute, completeAfter = 1, order = "fifo", selfTestPasses = true, maxRows = 32, maxInFlight = 3 })`.
  - It returns an object with the interface of `createGpuFft` in [audio-analysis.md § fftGpu.js](./contracts/audio-analysis.md): `available`, `reason`, `selfTest()`, `dispatch(windows)`, `poll()`, `inFlight`, `onLost(cb)`, `onRestored(cb)`, `destroy()`.
  - `compute(samples)` gives each window's magnitudes. By default it is the real `createCpuFft().analyse`, so results are realistic.
  - A dispatch finishes after `completeAfter` calls to `poll()`. With `order: "shuffled"`, finished dispatches come back newest first, to test the analyser's ordering.
  - Test controls:
    - `lose()`: `available` becomes false with reason `"lost"`, the `onLost` callbacks run, and in-flight dispatches never finish
    - `restore()`: the `onRestored` callbacks run, and `available` stays false until `selfTest()` passes again
    - `dispatches`: a log of the indexes in each dispatch
    - `selfTestCalls`: a count
- [X] T094 [US7] Write `web-client/src/__tests__/studio/audio/analyser.test.js` (uses T093) per [audio-analysis.md § analyser.js](./contracts/audio-analysis.md). Inject `now` and drive `pump()` by hand:
  - order: with `order: "shuffled"` and `completeAfter` 1–3, `onSpectrum` receives every index exactly once, in increasing order
  - takeover: advance `now` by 150 ms without `pump()`; the next `push()` analyses every undelivered window on the CPU, `stats.takeovers` is 1, and the GPU results that arrive later for those indexes are ignored
  - loss: with 3 dispatches in flight, `lose()` gives those windows from the CPU (no gap, no repeat) and `engine` becomes `"cpu"` with reason `"lost"`; after `restore()`, the next `pump()` runs the self-test, and new windows go to the GPU
  - a failing self-test at creation gives `engine` `"cpu"` and reason `"self-test"`; `force: "cpu"` never calls the fake; `gpu: null` gives reason `"no-gpu"`
  - safety valve: 173 undelivered windows (more than 2 s) drop the oldest, call `onDrop({ frames })`, and later indexes continue after the gap
  - `stats` (`analysed`, `onGpu`, `onCpu`, `inFlight`, `dropped`, `takeovers`) are right after each scenario; after `destroy()`, nothing more is emitted
- [X] T095 [P] [US7] Rewrite `web-client/src/__tests__/studio/audio/audioSession.test.js` for the server-free session ([audio-client.md § audioSession.js](./contracts/audio-client.md)). Use `audioStubs.js`, `deps.createGpuFft = () => fakeGpuFft(…)` (T093) and `analysisGpu: {}`:
  - **start**: state goes `idle → preparing → playing`, never `connecting`; the worklet loads before the microphone, and the analyser is created (and its self-test run) before the graph is built
  - a spy on `globalThis.WebSocket` is never called (SC-016)
  - **windows**: capture batches are resampled to 44,100 Hz, cut into windows by the framer, and `clock.noteSent(512)` runs once per window
  - **spectra**: they become feature frames whose timestamps are `f·512/44100`
  - `takeDue()` returns them on arrival (microphone mode)
  - `pump()` calls the analyser's `pump()`
  - `session.analysis` reflects `analyser.stats` and the engine; `force: "cpu"` is passed to the analyser; with `deps.createGpuFft` null, the reason is `"no-gpu"`
  - the store's `meta.engine` becomes `"gpu-glsl"`, `"cpu"` or `"mixed"`, following the engines that produced the frames
  - pause suspends the context, and play resumes the same stream: indexes and timestamps continue, with no reset
  - `stop()` destroys the analyser, stops the tracks and closes the context, is idempotent, and keeps `session.store` readable
  - the microphone failures (`mic-insecure`, `mic-denied`, `mic-missing`, `unsupported`) still map as before, and nothing in the session refers to `unreachable`, `busy`, `refused` or `lost`
  - keep the file-path tests (`undecodable`, `too-short`, the `DelayNode`), with `D` starting at 0.12 s
- [X] T096 [P] [US7] Update `web-client/src/__tests__/studio/audio/syncClock.test.js`:
  - without `initialDelay`, file mode starts with `D` at 0.12 s
  - `noteDropped({ frames: 3 })` advances later frames' indexes by 3 and their timestamps by `3·512/44100`
  - the existing tests are otherwise unchanged
- [X] T097 [P] [US7] Update `web-client/src/__tests__/studio/audio/messages.test.js`:
  - `FAILURE_CODES` is exactly `unsupported`, `mic-insecure`, `mic-denied`, `mic-missing`, `undecodable` and `too-short`
  - the texts are those of [audio-client.md § Failure codes](./contracts/audio-client.md), and the microphone texts do not mention an audio file
  - `retry` is true only for `mic-denied` and `mic-missing`
  - an unknown code returns the `unsupported` message
- [X] T098 [P] [US7] Update `web-client/src/__tests__/studio/audio/featureStore.test.js`:
  - `append(frame, engine)` records the engine, and `meta.engine` is `"gpu-glsl"` or `"cpu"` when only one engine contributed, and `"mixed"` otherwise
  - `toJSON()` puts `engine` right after `format`; update the byte-for-byte fixture to include it
  - `append(frame)` without an engine counts as `"cpu"`
- [X] T099 [P] [US7] Write `web-client/src/__tests__/studio/audio/audioController.test.js` per [audio-client.md § audioController.js](./contracts/audio-client.md), with a fake `createSession` (records the options it is given and exposes `state`, `analysis`, `store`, `latencyMs`, `framesPerSecond`, `pump`, `takeDue`, `play`, `pause`, `stop`, `retry`, `start`) and a recording `ctx`. Move here the session, action, message, notice and download assertions that `audioFluid/instance.test.js` has today:
  - `action("mic")`: stops any current session, creates one with `{ kind: "mic", analysisGpu, force }`, calls `ctx.requestPlay()` and `start()`. With `readAddress` returning `"?fft=cpu"`, `force` is `"cpu"`.
  - `action("stop")` stops the session and keeps its store. `action("download")` with no data calls `ctx.reportNotice("No data yet: use the microphone first.")`; with data it calls `downloadBlob` (mock `core/exportFile.js`) with `application/json` and the file name rule of [feature-dataset.md](./contracts/feature-dataset.md).
  - state handling:
    - `failed` → `ctx.showMessage` with "Try again" for the retryable codes, and `onAction` calls `retry()`
    - `paused` with `needsGesture` → the gesture message
    - `playing` → `ctx.clearMessage()`
    - a drop → a notice at most once every 10 s
  - `pump()` and `takeFrames(values)` act once each until `endFrame()`:
    - `takeFrames` returns `{ frames: due, demo: false }` while a session is playing
    - with no session and `values.demo` on, it returns one `demoFrame` with `demo: true`
    - otherwise it returns `{ frames: [], demo: false }`
  - `report({ levels })` sends two panels:
    - **Microphone** (`slot: "controls"`), with the existing fields
    - **Analysis**, `{ engine, analysed, onGpu, onCpu, inFlight, dropped }`: `engine` shows `"not started"` before any session, the [audio-analysis.md](./contracts/audio-analysis.md) text while a session runs, and the last values after Stop
  - `setPlaying(true/false)` calls `play()`/`pause()` only while a session is active; `destroy()` stops the session, and nothing is reported afterwards
- [X] T100 [P] [US7] Update `web-client/src/__tests__/studio/audioFluid/instance.test.js` for `createAudioFluidInstance({ config, ctx, fluid, controller })`. Use the real `createAudioController` with the fake session factory, and keep only what belongs to the fluid:
  - `step()` calls `controller.pump()` and `takeFrames()`, injects `mapping.step` splats before `fluid.step()`, and applies `DEMO_STRENGTH` (0.4) to demo frames
  - a second `step()` in the same animation frame gets no frames; `render()` calls `controller.endFrame()`
  - the fixed `FLUID_VALUES` and the palette colours are unchanged
  - keys `m`, `s` and `d` call `controller.action`, and other pointer events go to `fluid.pointer`
  - `destroy()` calls `controller.destroy()` and `fluid.destroy()`
  - the panel titles are "Microphone" and "Analysis"; "WebSocket /fft (PCM)" no longer appears
- [X] T101 [P] [US7] Extend `web-client/src/__tests__/studio/audioFluid/config.test.js`:
  - the module's `howItWorks` and the `audio-fluid` catalog entry's `summary` contain neither "server" nor "FFTW"
  - `howItWorks` contains "graphics card"
- [X] T102 [P] [US7] Write `server/test/native/fftFixture.test.js` per [fft-program.md § The browser parity fixture](./contracts/fft-program.md), using Node built-ins and `test/helpers/audio.js` only. Guard it with `nativeSkip()`:
  - import `paritySignal` from `../../../web-client/src/studio/audio/analysis/testSignal.js`
  - pipe its little-endian bytes through `fftBin()`
  - compare the output with `../../../web-client/src/__tests__/fixtures/fftc-parity.f32` within `1e-4 + 1e-6·|value|`
  - check that the file's SHA-256 equals the sidecar's `sha256`

### Part A — implementation

- [X] T103 [P] [US7] Create `web-client/src/studio/audio/analysis/config.js` exporting the frozen `ANALYSIS` of [audio-analysis.md § config.js](./contracts/audio-analysis.md), with a comment that the values must equal `N`, `HOP` and `BINS` in `/fft.c`
- [X] T104 [P] [US7] Create `web-client/src/studio/audio/analysis/testSignal.js` with **no imports**, because the server's test and `deploy-fft.yml` load it with Node built-ins only:
  - export `PARITY_SAMPLES = 44100` and `paritySignal()` → `Float32Array(44100)`, with exactly the segments in [audio-analysis.md § testSignal.js](./contracts/audio-analysis.md)
  - use only `+ − × ÷`, comparisons, `Math.imul`, a mulberry32 PRNG (seed `0x5A17`) and numeric-literal constants, including the resonator coefficients, which are precomputed and written as literals
  - never call `Math.sin`, `cos`, `exp`, `log`, `pow` or `random`
  - document the segment boundaries in a comment
- [X] T105 [US7] Create `server/test/manual/makeFftFixture.js` (depends on T104). It runs as `node server/test/manual/makeFftFixture.js [--fft <path>]`, with `FFT_BIN` or `<repo>/fft` as the default:
  - pipe `paritySignal()` through the binary
  - write `web-client/src/__tests__/fixtures/fftc-parity.f32` (exactly 176,472 bytes) and `fftc-parity.json` `{ frames: 86, bins: 513, sha256, signal: "paritySignal@1", fftC: <sha256 of fft.c> }`

  Then build `fft` (`cd server && npm run build:fft`, which needs `libfftw3-dev`; use WSL or a CI run if the local machine lacks it), run the script, and commit both fixture files.
- [X] T106 [P] [US7] Create `web-client/src/studio/audio/analysis/framer.js`: `createFramer({ fftSize, hopSize })` → `{ push(samples): AnalysisWindow[], reset() }`, per [audio-analysis.md § framer.js](./contracts/audio-analysis.md) and [data-model.md §2.7](./data-model.md). The buffer starts as zeros, it shifts by `hopSize`, and each window gets its own copy of `samples`.
- [X] T107 [P] [US7] Create `web-client/src/studio/audio/analysis/fftCpu.js` per [audio-analysis.md § fftCpu.js](./contracts/audio-analysis.md):
  - `windowTable(N)` and `twiddleTable(N)`, both `Float64Array`
  - `createCpuFft({ fftSize })` → `{ analyse(samples, out?) }`, an iterative radix-2 decimation-in-time complex FFT in `Float64Array`s, with a precomputed bit-reversal table
  - the output is raw magnitudes for bins 0…512 in a `Float32Array(513)`, with no allocation per call when `out` is passed
- [X] T108 [US7] Create `web-client/src/studio/audio/analysis/analyser.js` (depends on T107): `createAnalyser({ config, cpu, gpu, force, now, takeoverMs = 100, maxBacklogS = 2, onSpectrum, onDrop })`, implementing rules 1–8 of [audio-analysis.md § analyser.js](./contracts/audio-analysis.md) and the states of [data-model.md §2.8](./data-model.md):
  - choose the engine at creation, running `gpu.selfTest()` when `gpu` is given and `force` is not `"cpu"`
  - keep the `undelivered` map, `pending`, the `results` map and `nextIndex`
  - run the takeover check in `push()`
  - in `pump()`: re-test after a restore, then poll, then dispatch
  - on loss, re-analyse every undelivered window on the CPU
  - apply the safety valve
  - provide `stats` and `destroy()`
  - export `engineLabel(engine, reason)`, which returns the texts of the readout table in that section
- [X] T109 [P] [US7] In `web-client/src/studio/audio/syncClock.js`:
  - change the default `initialDelay` from 0.25 to 0.12
  - update the header comment: drops are now local only (the analyser's safety valve, through `noteDropped({ frames })`)
  - no formula changes
- [X] T110 [P] [US7] In `web-client/src/studio/audio/featureStore.js`:
  - `append(frame, engine = "cpu")` counts frames per engine
  - `meta.engine` is a getter returning `"gpu-glsl"`, `"cpu"` or `"mixed"`
  - `toJSON()` emits `engine` right after `format`
  - `clear()` resets the counts
- [X] T111 [P] [US7] In `web-client/src/studio/audio/messages.js`:
  - keep only `unsupported`, `mic-insecure`, `mic-denied`, `mic-missing`, `undecodable` and `too-short`, with the texts of [audio-client.md § Failure codes](./contracts/audio-client.md)
  - drop the "audio file" phrases from the microphone texts
  - make `messageFor` fall back to `unsupported`
- [X] T112 [US7] Rework `web-client/src/studio/audio/audioSession.js` per [audio-client.md § audioSession.js](./contracts/audio-client.md) (depends on T103, T106–T111):
  - remove the `fftClient.js` import, `connect()`, `onClientClose`, the idle and lost handling, the `requests` getter and the `connecting` state
  - `browserAudioDeps()` loses `WebSocket` and `fftUrl`, and gains `createGpuFft: null` (T122 sets the real factory)
  - **options**: `createAudioSession({ kind, file, audioContext, analysisGpu, force = "auto", onState, onDrop, deps })`
  - **start**, after the microphone or file is ready:
    - create the clock: `createSyncClock({ mode, sampleRate: ANALYSIS.sampleRate, fftSize: ANALYSIS.fftSize, hopSize: ANALYSIS.hopSize, initialDelay: lastDelay ?? 0.12, onDelayChange })`
    - create `createFeatureExtractor(ANALYSIS)`, the store (from `ANALYSIS` and the source) and `createFramer(ANALYSIS)`
    - create the analyser: `createAnalyser({ config: ANALYSIS, cpu: createCpuFft(ANALYSIS), gpu: deps.createGpuFft && analysisGpu ? deps.createGpuFft(analysisGpu, { fftSize: 1024 }) : null, force, now: deps.now, onSpectrum, onDrop })`
    - then build the graph and resume
  - **batches**: anchor as before → `resampler.push` → `framer.push` → for each window, `clock.noteSent(512)` and `analyser.push(window)`
  - **`onSpectrum(magnitudes, index, engine)`**: `clock.nextFrame(nowContext(), ctx.currentTime)` → `extract` → queue → `store.append(frame, engine)` → `session.onFrame`
  - **`onDrop({ frames })`**: `clock.noteDropped({ frames })`, then the `onDrop` callback
  - add `pump()` (calls `analyser?.pump()`) and the `analysis` getter (`{ engine, reason, ...analyser.stats }`, kept after stop)
  - `teardown()` calls `analyser.destroy()`; `retry()` restarts only from `failed`
- [X] T113 [US7] Remove the client side of `/fft`, `web-client/src/studio/audio/fftClient.js` and its test (depends on T112):
  - delete `web-client/src/studio/audio/fftClient.js` and `web-client/src/__tests__/studio/audio/fftClient.test.js`
  - remove `FakeWebSocket` from `web-client/src/__tests__/helpers/audioStubs.js` (no test uses it any more)
  - keep the `/fft` proxy in `web-client/vite.config.js` (the server endpoint is kept)
  - `grep -r "fftClient\|connectFft\|fftUrl" web-client/src` must find nothing
- [X] T114 [US7] Move `web-client/src/studio/visualizations/audioFluid/demo.js` to `web-client/src/studio/audio/demo.js`, and `web-client/src/__tests__/studio/audioFluid/demo.test.js` to `web-client/src/__tests__/studio/audio/demo.test.js`. Update every import (`audioFluid/instance.js` and the test), with no change in behaviour.
- [X] T115 [US7] Create `web-client/src/studio/audio/audioController.js` per [audio-client.md § audioController.js](./contracts/audio-client.md) (depends on T112, T114).
  - Move into it, unchanged in behaviour, from `audioFluid/instance.js`:
    - session start and stop, and `ctx.requestPlay()`
    - `onState` handling (messages, "Try again", the gesture message)
    - the drop notice at most every 10 s, the last store, last latency and last analysis
    - `download()`
    - the `unsupported` check
  - Add:
    - `pump()` and `takeFrames(values)` with their once-per-frame guards, re-armed by `endFrame()`, with demo frames from `audio/demo.js` and their `demoStep`
    - `force` from `readAddress()` (`?fft=cpu`)
    - `report({ levels })` with the Microphone and Analysis panels; the Analysis `engine` uses `engineLabel` from `analyser.js`
- [X] T116 [US7] Put the fluid on the controller in `web-client/src/studio/visualizations/audioFluid/instance.js`, `audioFluid/index.js` and `web-client/src/studio/catalog.js` (depends on T115):
  - `web-client/src/studio/visualizations/audioFluid/instance.js`: `createAudioFluidInstance({ config, ctx, fluid, controller, now })` keeps the mapping, `inject`, `FLUID_VALUES`, `withFluidValues`, the palette colours, the keys and pointer, and delegates the rest to the controller, per [audio-fluid-module.md §4](./contracts/audio-fluid-module.md):
    - `step()`: `controller.pump()`, then `takeFrames(values)`
    - `render()`: `fluid.render()`, `controller.pump()`, a report every 30 renders, then `controller.endFrame()`
    - remove `DETAILS_TITLE`, `HOP_MS`, `CONNECTION` and the WebSocket panel
  - `web-client/src/studio/visualizations/audioFluid/index.js`:
    - create `createAudioController({ ctx, analysisGpu: gpu })` and pass it in
    - replace the `howItWorks` server sentence with "Your browser splits the sound into frequencies 86 times a second, on your graphics card when it can; nothing is sent anywhere."
  - `web-client/src/studio/catalog.js`: change the `audio-fluid` summary to "Speak or sing into your microphone: your browser analyses your voice on the graphics card and the fluid moves with it."
- [ ] T117 [US7] *(Partly done 2026-12-12, see measurements.md: `npm test` green; the walkthrough rows that need no person pass in the production build with the server stopped, including the worklet and no `/fft` request. Remaining: SC-004 on the CPU engine, and the rows that need a voice.)* Validate Part A and record the results in `specs/006-sync-audio-visual/measurements.md`:
  - `cd web-client && npm test` is green
  - with the **server stopped** and `npm run dev`, go through [quickstart.md §3](./quickstart.md) rows 1–8. The Analysis panel says `CPU` until T122.
  - [quickstart.md §5](./quickstart.md) row 5 (every visualization works with the server stopped); `…/studio/audio-fluid?gpu=off` shows the fluid's graphics message; a denied microphone shows `mic-denied` with "Try again"
  - `npm run build && npm run preview`: the capture worklet loads in the production build (research R9) and DevTools shows no `/fft` request
  - measure SC-004 on the CPU engine ([quickstart.md §6](./quickstart.md) item 1, CPU half)

**Checkpoint (MVP of the revision)**: the studio works with the server stopped, on the CPU engine, with parity against `fft.c` proven in jsdom. It can be deployed on its own.

### Part B — tests (write first; they must fail; need Phase 10)

- [X] T118 [P] [US7] Write `web-client/src/__tests__/gpu/audioAnalysis.gpu.test.js` per [audio-analysis.md § fftGpu.js Tests](./contracts/audio-analysis.md). Use a canvas from `gpuHarness.js` and `openGpu(canvas, { need: ["webgl2", "floatTarget"] })`:
  - for every window of `paritySignal()`, `createGpuFft(gpu)` output matches `createCpuFft().analyse` within `1e-3 + 1e-4·|ref|`, in batches of 1, 2, 7 and 32 rows (`dispatch()`, then `poll()` between `requestAnimationFrame`s until done, at most 3 frames)
  - `poll()` returns each dispatch's windows in index order; with 3 dispatches pending, `dispatch()` returns false
  - `selfTest()` passes on SwiftShader
  - loss during a dispatch: after `WEBGL_lose_context.loseContext()`, `available` is false and the dispatch never returns; after `restoreContext()` and `selfTest()`, the output matches again
  - with WebGL 1 forced (`__VIZ_GL_VERSION__ = 1` and `resetProbeCache()`), `available` is false and `reason` is `"no-webgl2"`
  - end to end: `createAnalyser` with the real GPU and CPU engines over all windows of `paritySignal()`, pumped once per animation frame, emits all 86 spectra in order, each within the bound, with `stats.onGpu > 0`
- [X] T119 [P] [US7] Update `web-client/src/__tests__/gpu/audioFluid.gpu.test.js` ([audio-fluid-module.md §8](./contracts/audio-fluid-module.md)):
  - inject the stub session through the controller's `createSession`
  - give the stub `pump()` and `analysis`, and remove `requests`
  - the three existing checks are unchanged

### Part B — implementation

- [X] T120 [P] [US7] Create `web-client/src/studio/audio/analysis/fftShaders.js` exporting the three GLSL ES 3.00 fragment shaders of [audio-analysis.md § Passes](./contracts/audio-analysis.md), each declaring `out vec4 fragColor;` (the toolkit adds `#version` and precision):
  - `FFT_FIRST`: p = 1, windowed samples read from `uSamples` and `uWin`, 4 per texel
  - `FFT_STAGE`: exactly the code in the contract, with `uIn`, `uTw`, `uP` and `uHalf`
  - `FFT_MAGNITUDE`: 4 bins per texel; bins past 512 are 0
- [X] T121 [US7] Create `web-client/src/studio/audio/analysis/fftGpu.js` (depends on T120, T107, T104 and Phase 10): `createGpuFft(gpu, { fftSize = 1024, maxRows = 32, maxInFlight = 3 })`, per [audio-analysis.md § fftGpu.js](./contracts/audio-analysis.md):
  - **availability**: `reason` is `"no-webgl2"` unless `gpu.caps.webgl2`, and `"no-float-targets"` unless `gpu.caps.floatTarget`
  - **resources**:
    - `SAMPLES` 256 × `maxRows`
    - `WIN` 256 × 1 and `TW` 512 × 1, made with `data` and `keepData: true` from `windowTable` and `twiddleTable` rounded to float32
    - a complex `gpu.pair` of 1024 × `maxRows`
    - `MAG` 129 × `maxRows`
    - all `rgba32f` with nearest filtering
  - **programs**: `gpu.program("fft:first" | "fft:stage" | "fft:magnitude", src, { glsl: 300 })`
  - **`dispatch(windows)`**:
    - pack the windows into `Float32Array(256·4·rows)` and `gpu.upload` them
    - run pass 1, then passes 2–10 with `uP = 2, 4, …, 512` (swapping the pair after each), then the magnitude pass, each with `viewport: [0, 0, width, rows]`
    - start `gpu.readbackAsync(MAG, { x: 0, y: 0, w: 129, h: rows })`
    - record `{ handle, indexes }`
    - return false while `maxInFlight` records are pending, or while lost
  - **`poll()`**: walk the records oldest first, and stop at the first unfinished one; for each finished one, slice 513 floats per row (the rows are 516 floats wide)
  - **`selfTest()`**: frame 10 of `paritySignal()` via `createFramer`, dispatched, then read with the synchronous `gpu.readback(MAG)` and compared with `createCpuFft().analyse` within the parity bound. It sets `available` and `reason`.
  - **loss and restore**: forward `gpu.onLost`/`onRestored`; on loss, set `available = false` and `reason = "lost"`, and drop the records
  - **`destroy()`**: dispose every target and cancel open handles
- [X] T122 [US7] Wire the GLSL engine into `web-client/src/studio/audio/audioSession.js` (depends on T121, T112):
  - in `web-client/src/studio/audio/audioSession.js`, set `browserAudioDeps().createGpuFft = createGpuFft` (from `analysis/fftGpu.js`)
  - check that `audioFluid/index.js` passes its `gpu` (T116), so the fluid uses the GLSL engine on WebGL 2 with float targets and the CPU engine on WebGL 1
  - check that the analyser re-runs the self-test after `gpu.onRestored`, and switches back
  - `cd web-client && npm test && npm run test:gpu` is green
- [X] T123 [P] [US7] In `.github/workflows/deploy-fft.yml`, step "build and check on the runner", run `FFT_BIN=$PWD/fft REQUIRE_NATIVE=1 node --test server/test/native/fftFixture.test.js` after `fftProgram.test.js`, so a change to `fft.c` that breaks browser parity fails before deploying (depends on T102, T105). `deploy-server.yml` already runs every server test, including this one.
- [ ] T124 [US7] *(Partly done 2026-12-12, see measurements.md: `GPU (GLSL)`, `?fft=cpu`, context loss with `"engine": "mixed"` and no gap, forced WebGL 1, and the parity numbers. Remaining: the hidden tab (headless tabs never hide), SC-004 for the GLSL engine and SC-013, on a real GPU.)* Validate Part B and record the results in `specs/006-sync-audio-visual/measurements.md`:
  - [quickstart.md §3](./quickstart.md) row 3 shows `GPU (GLSL)` on a WebGL 2 device
  - [§5](./quickstart.md) rows 1–4: `?fft=cpu`; `loseContext`/`restoreContext` (no timestamp gap in Download data, `"engine": "mixed"`); a hidden tab for 30 s (no gap, `onCpu` grew); forced WebGL 1 (the CPU engine)
  - [§6](./quickstart.md) items 1 (the GLSL half of SC-004), 2 (SC-013) and 5 (parity numbers)

**Checkpoint**: US7 is complete. Both engines are proven against `fft.c`, the GLSL engine runs where it can, and the studio never uses the server.

---

## Phase 12: User Story 8 - Fly over the dunes with your voice (Priority: P2)

**Goal**: A second card in Sync Audio Visual, "Audio-reactive dunes", built from `dunes-glsl-architecture.pdf`: columns → horizon → surface, transform feedback particles hidden behind crests, motes, and the terrain composited under the particles. The studio adds the sky, the vignette and a GLSL band-envelope pass. The voice drives it through the same microphone pipeline and detector as the fluid.

**Independent Test**: [quickstart.md §4](./quickstart.md) rows 1–10.
- The dunes are drawn as in the blueprint's Figure 4.
- Speaking speeds the flight up and kicks up dust; silence settles the dust within 2 s.
- Recordings show the sky and the vignette.
- `?gpu=off` shows the WebGL 2 message.
- The GPU tests match the CPU reference.

**Depends on**: Phase 10 (toolkit), and from US7: the session and controller (T112, T115) and the moved demo (T114). The dunes pick up the GLSL engine automatically once T122 is done; before that they analyse on the CPU.

### Tests (write first; they must fail)

- [X] T125 [P] [US8] Write `web-client/src/__tests__/studio/audio/levels.test.js` for `createLevels()` ([audio-client.md § levels.js](./contracts/audio-client.md)). Copy the expected numbers from `audioFluid/mapping.js` as it is today:
  - the gate opens at −45 dBFS of `power` (0.25 on the fixed scale) and closes 3 dB (0.05) below it; a level hovering between the two does not flicker
  - frames with `voiceActive: false` count as quiet, and frames without the field count as voice
  - `auto` sensitivity:
    - a −30 dB copy of a sequence gives the same envelopes after 120 steps
    - nothing under the gate counts
    - full strength needs at least 15 dB (0.25) above the bottom
  - the attack is 30 ms; the release is 30 ms + smoothing × 600 ms (compare the step response after 1 and 10 steps with `1 − exp(−n/60/τ)`)
  - the last frame is held for 15 steps and dropped after that
  - `reset()` clears everything
- [X] T126 [P] [US8] Write `web-client/src/__tests__/studio/audioDunes/mapping.test.js` with every test in [audio-dunes-module.md §9](./contracts/audio-dunes-module.md) (calm drive; `burst` decay; non-voice frames; field ranges and monotonicity; zero `bands` when not voiced; within 1% of calm after 3 s of silence; determinism)
- [X] T127 [P] [US8] Write `web-client/src/__tests__/studio/audioDunes/camera.test.js` per [audio-dunes-module.md §10](./contracts/audio-dunes-module.md):
  - set the position directly to 10 hours at 4 units/s; every phase is in [0, 2π), and `Math.sin(phase)` matches `Math.sin` of the unreduced double argument within 1e-9
  - `speed` eases toward its target with `SPEED_EASE_S`
  - `packFrame()` byte offsets: `uPhase` at 0, `uView` 16, `uCam` 32, `uAnim` 48, `uDelta` 64, `uCanvas` 80, `uInts` 96 (`Uint32`), `uAudio` 112; 128 bytes in all
  - `firstUsefulStep()` equals a brute-force scan
- [X] T128 [P] [US8] Write `web-client/src/__tests__/studio/audioDunes/config.test.js`:
  - `glslConstants()` declares every ALL_CAPS identifier used in the 12 `audioDunes/shaders/*.glsl` files (import them with `?raw`) that the shader itself does not `#define`, and with the values of `config.js`
  - `particleCounts(w, h)` stays within 26,000–110,000 particles and 110–320 motes, and does not decrease as the area grows
  - the inverse-depth step formula gives `Z_NEAR` at k = 0 and `Z_FAR` at k = 219
- [X] T129 [P] [US8] Write `web-client/src/__tests__/studio/audioDunes/motes.test.js` per [audio-dunes-module.md §11](./contracts/audio-dunes-module.md):
  - the same seed gives the same sequence
  - the count follows `particleCounts`
  - kind 2 is used farther than 3 units and kind 3 nearer
  - `project()` writes 6 floats per mote
- [X] T130 [P] [US8] Write `web-client/src/__tests__/studio/audioDunes/reference.test.js` per [audio-dunes-module.md §12](./contracts/audio-dunes-module.md):
  - `surfaceStep` equals `surfaceStepLinear` for every row of 50 seeded random columns
  - `horizon` never increases
  - `encodeRow`/`decodeRow` round-trip within 0.0625 px over −1024 … 7168
- [X] T131 [P] [US8] Write `web-client/src/__tests__/studio/audioDunes/instance.test.js` with a fake renderer (records `step`, `render`, `setPalette`, `resize`, `destroy`) and a fake controller, per [audio-dunes-module.md §8 and §15](./contracts/audio-dunes-module.md):
  - actions and `setPlaying` are delegated
  - frames are taken once per animation frame; the demo runs only with `demo` on and no source
  - `reset()` leaves the session untouched and re-seeds the motes from the seed
  - `update(cfg, ["palette"])` calls `setPalette` without restarting
  - keys `m`, `s` and `d` run the actions, and drags return false
  - `destroy()` stops the controller and the renderer
  - the unsupported instance (no `openGpu`): its message text is shown, it is marked `unsupported: true`, and its methods do nothing
- [X] T132 [P] [US8] Update the catalog tests in `web-client/src/__tests__/studio/studio.test.jsx`, `web-client/src/__tests__/openGraph.test.js` and `web-client/src/__tests__/studio/sweep.contract.test.js`:
  - `web-client/src/__tests__/studio/studio.test.jsx`: "the catalog lists 26 visualizations in 6 categories" (`toHaveLength(26)` for cards and for `.card-thumb img`), plus a test that the Sync Audio Visual section's cards are "Audio-reactive fluid" then "Audio-reactive dunes"
  - `web-client/src/__tests__/openGraph.test.js`: `toHaveLength(26)`
  - `web-client/src/__tests__/studio/sweep.contract.test.js`: `NO_SWEEP = new Set(["audio-fluid", "audio-dunes"])`
- [X] T133 [P] [US8] Write `web-client/src/__tests__/gpu/audioDunes.gpu.test.js` with checks 1–8 of [audio-dunes-module.md §15](./contracts/audio-dunes-module.md), at 320 × 240 with seed 1. Use the module through `runGpu` with `demo: true`, and drive `inst.__debug.renderer` directly for the full-drive and calm scenarios.

### Implementation

- [X] T134 [US8] Create `web-client/src/studio/audio/levels.js`:
  - move into it, from `web-client/src/studio/visualizations/audioFluid/mapping.js`: the gate with hysteresis, the voice-only rule, `normalise` (auto and fixed sensitivity, with peaks), `smooth` (attack and release), the 15-step hold, and their constants
  - export `createLevels()` → `{ step(frames, values) → { gateOpen, voiced, onset, held, env: { bass, mid, treble, power, colour } }, reset() }`, `centroidPosition` and `fixedScale`
  - `audioFluid/mapping.js` keeps the splat rules and calls `createLevels()`
  - `audioFluid/mapping.test.js` must pass **unchanged**
- [X] T135 [P] [US8] In `web-client/src/studio/core/palettes.js`:
  - add `dusk` to `STOPS` with the starting stops `["#0A0F24", "#1C1F45", "#33356A", "#4E4F86", "#6F6A9E", "#B07C9C", "#F2CBB0"]` (tuned in T149)
  - export `DUSK_OPTION = { value: "dusk", label: "Dusk" }`
  - do **not** add it to `PALETTE_OPTIONS` or `VIVID_PALETTE_OPTIONS`; other modules' lists stay unchanged
- [X] T136 [P] [US8] Create `web-client/src/studio/visualizations/audioDunes/config.js` with every constant in [audio-dunes-module.md §4](./contracts/audio-dunes-module.md):
  - store the wave constants as `W_KX` and `W_KZ` (wavenumber × direction, precomputed in double precision from `W_DIR` and `W_LEN`), together with `W_AMP` and `W_SPEED`
  - `particleCounts(width, height)`
  - `stepDepth(k)`
  - `glslConstants()`, returning `const` declarations: `int` for counts, floats always with a decimal point, and `vec3`/`vec4` for vectors
- [X] T137 [P] [US8] Create `web-client/src/studio/visualizations/audioDunes/reference.js` (depends on T136) per [audio-dunes-module.md §12](./contracts/audio-dunes-module.md):
  - `columnRows(config, frame, c)`, `horizon(rows)`, `surfaceStep(horizonRows, y)` (9-probe binary search), `surfaceStepLinear` and `encodeRow`/`decodeRow`, all in double precision
  - `frame` holds the same values as the `Frame` block
- [X] T138 [P] [US8] Create `web-client/src/studio/visualizations/audioDunes/camera.js` (depends on T136) per [audio-dunes-module.md §10](./contracts/audio-dunes-module.md):
  - `createCamera(config, seed)` → `{ advance(drive, dt), phases, x, z, dX, dZ, speed, t, step, firstUsefulStep(view, swell), packFrame(view, drive, seed) → ArrayBuffer(128), reset() }`
  - reduce phases each step with `((a % TAU) + TAU) % TAU` in double precision
- [X] T139 [P] [US8] Create `web-client/src/studio/visualizations/audioDunes/motes.js` (depends on T136) per [audio-dunes-module.md §11](./contracts/audio-dunes-module.md): `createMotes(count, rng)` → `{ step(camera, rng, dt), project(camera, view) → Float32Array(count × 6), resize(count), reset(rng) }`
- [X] T140 [P] [US8] Create `web-client/src/studio/visualizations/audioDunes/mapping.js` (depends on T134): `createDunesMapping()` → `{ step(frames) → DunesDrive, reset() }`, per [audio-dunes-module.md §9](./contracts/audio-dunes-module.md) and [data-model.md §4.2–4.3](./data-model.md), using `createLevels()`
- [X] T141 [P] [US8] Write the shaders for passes 1–3 in `web-client/src/studio/visualizations/audioDunes/shaders/`, per [audio-dunes-module.md §3, §5, §7](./contracts/audio-dunes-module.md) and BP §4, §7. Rows are measured from the top of the canvas, as in BP Figure 2: convert from `gl_FragCoord.y` where needed.
  - `common.glsl`:
    - `layout(std140) uniform Frame { vec4 uPhase; vec4 uView; vec4 uCam; vec4 uAnim; vec4 uDelta; vec4 uCanvas; uvec4 uInts; vec4 uAudio; };`
    - `uniform sampler2D uPalette;` and `vec3 palette(float t)`, which samples at `clamp(t + (uAudio.w − 0.5) * 0.2, 0.0, 1.0)`
    - `vec3 terrain(vec2 p)`: height and the two slopes at the camera-relative point `p`, from one `vec4` `sin` and one `cos` of `uPhase + W_KX * p.x + W_KZ * p.y`, with amplitudes `W_AMP * uAudio.z`
    - `float light(vec3 hs, out float sheen)`: soft diffuse from the normal `normalize(vec3(−dhdx, 1, −dhdz))` and `LIGHT`, and a sheen with exponent `SHEEN_POWER`
    - `float stepDepth(int k)`
    - `vec2 encodeY(float px)` / `float decodeY(vec2 rg)`: `(px + 1024) · 8` as 16 bits in red and green
    - a PCG hash, `uint pcg(uint)` and `float rand01(uint a, uint b, uint c)`
  - `fullscreen.vert.glsl`: an oversized triangle from `gl_VertexID`, with `out vec2 vUv`
  - `columns.frag.glsl`: texel `(c, k)` computes the screen column `x = (c + 0.5)·CELL`, then `x_c = (x − uCam.x)·z_k / uView.z`, then `row = uView.w − (terrain(vec2(x_c, z_k)).x − uCam.y)·uView.z / z_k`, and writes `encodeY(row)`
  - `occlusion.frag.glsl`: texel `(c, k)` writes the running minimum of `decodeY(S(c, j))` for `j` from `int(uAnim.z)` to `k`, using `texelFetch`
  - `surface.frag.glsl`: for `SURF` texel `(c, y)`, find the first `k` with `OCC(c, k) ≤ y` by a 9-probe binary search over `[uAnim.z, STEPS − 1]`. With none, write alpha 0. Otherwise recompute `terrain` and `light` at `k*`, take `mix(palette(0.15), palette(0.70), diffuse)` plus the sheen, blend in fog toward `palette(0.45)` by distance, and write alpha 1.
- [X] T142 [P] [US8] Write the shaders for passes 4–6 in `web-client/src/studio/visualizations/audioDunes/shaders/`, per [audio-dunes-module.md §7](./contracts/audio-dunes-module.md) and BP §5:
  - `particles.update.vert.glsl`:
    - inputs `in vec4 aState` (x, z, age, life) and `in float aSeed`; transform feedback outputs `out vec4 vState; out float vSeed;`
    - each step: `x −= uDelta.x`, `z −= uDelta.y`, `age += uAnim.w`
    - an expired particle respawns at age 0; one out of view (`z < Z_NEAR`, `z > Z_FAR`, or outside the field of view) respawns at `age = RESPAWN_OUT_OF_VIEW_LIFE · life`
    - respawn position: `z = 1 / mix(1/Z_NEAR, 1/Z_FAR, r1)`, `x` uniform within the view cone at that `z`, `life = LIFE_MEAN · (0.6 + 0.8·r3)`
    - `r` comes from `rand01(gl_VertexID, uInts.x, uInts.y)`
  - `particles.draw.vert.glsl`:
    - sits each particle on the terrain, plus `uAnim.x·(0.15 + 0.5·r)` of lift, plus `uAudio.x·1.2·exp(−z/6)` of burst near the camera, then projects it
    - depth step `k` is the inverse of `stepDepth`, and the column is `floor(sx / CELL)`
    - **hidden** when off screen, or when `sy > decodeY(OCC(column, k)) + HIDE_TOLERANCE_PX`; it is then moved outside the clip volume
    - shading: diffuse, sheen, fog, a fade-in/out envelope, and the left-to-right ramp `(0.55 + 0.45·sx/width)` × `(1 + SPEC(band))`, where `band = 32·log(f/20)/log(1000)` for `f = 20·1000^(sx/width)`
    - a glint when `r < GLINT_FRACTION`, with brightness × `(1 + 2·uAudio.y)`
    - the sprite kind comes from radius and distance (BP §5.2)
    - outputs: premultiplied colour, kind and radius; `gl_PointSize` clamped to `ALIASED_POINT_SIZE_RANGE`
    - also writes `out vec4 vDebug = vec4(sx, sy, float(k), drawn ? 1.0 : 0.0)` for the debug capture
  - `motes.vert.glsl`: reads the CPU-projected mote (screen x, y, radius, alpha, kind, depth step) and applies the same hide test against `OCC`
  - `sprite.frag.glsl`, for the four kinds of BP §5.2:
    - kind 0: a single dot spread over the four nearest pixels (bilinear)
    - kind 1: an anti-aliased disc
    - kind 2: a glow, a radial gradient with a bright core
    - kind 3: bokeh, a soft disc with a faint rim
    - the output is premultiplied
- [X] T143 [P] [US8] Write the remaining shaders in `web-client/src/studio/visualizations/audioDunes/shaders/`:
  - `composite.frag.glsl` (BP §6):
    - sample `SURF` at `0.5 + (vUv − 0.5) / 1.01`
    - use the 3 × 3 kernel `(0.28125, 0.4375, 0.28125)` per axis, with taps 2 canvas pixels apart
    - output the terrain premultiplied by its alpha
  - `present.frag.glsl`:
    - `sky(y)` runs from `palette(0.05)` at the top to `palette(0.55)` at the horizon row, and stays at that colour below it
    - `final = LAYER.rgb + sky·(1 − LAYER.a)`
    - multiply by `1 − VIGNETTE_STRENGTH·smoothstep(VIGNETTE_INNER, 1.0, r)`, where `r` is the aspect-corrected distance from the centre
    - alpha 1
  - `spectrum.frag.glsl` (32 × 1):
    - `env += (target − env)·(1 − exp(−uAnim.w/τ))`, with `τ = 0.03` while rising and `0.3` while falling
    - `target = texelFetch(uSpecIn, …).r`
- [X] T144 [US8] Create `web-client/src/studio/visualizations/audioDunes/renderer.js`, part 1 (depends on T086–T089, T136, T141, T143). `createDunesRenderer(gpu, config, ctx)`:
  - **programs**: import every shader with `?raw`, and assemble each program as `glslConstants(config) + common + stage` with `gpu.program(name, …, { glsl: 300, vertex, uniformBlocks: { Frame: 0 } })`
  - **the Frame block**: a `gpu.buffer(new Float32Array(32), { dynamic: true })`, filled from `camera.packFrame(...)` and bound with `gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo.glBuffer)` before each pass group
  - **resources**, sized from the canvas (`sW = ceil(width / CELL)`): `S` and `OCC` (`sW × 220`, `rgba8`, nearest), `SURF` (`sW × sH`, `rgba8`, linear) and `LAYER` (canvas size, `rgba8`)
  - **`render(camera, motes)`**:
    - passes 1–3 with `gpu.draw`
    - clear `LAYER` to transparent (bind its framebuffer, `gl.clearColor(0, 0, 0, 0)`, `gl.clear`)
    - `renderParticles` (T145)
    - pass 7: `gpu.draw(composite, { uSurf: SURF }, LAYER, { blend: "under" })`
    - pass 8: `gpu.draw(present, { uLayer: LAYER, uPalette }, null)`
  - **other methods**:
    - `setPalette(lut)` → `gpu.paletteTexture(lut)`
    - `resize(w, h)` → `gpu.resize` for each target
    - `destroy()`
  - **debug readers** (not in production builds): `readColumns()` and `readHorizon()` (decoded rows), `readSurface()`, `readFrame()` and `readLayer()`
- [X] T145 [US8] Complete `web-client/src/studio/visualizations/audioDunes/renderer.js`, part 2 (depends on T142, T144):
  - **particle state**: two `gpu.buffer(new Float32Array(n·5), { dynamic: true })` buffers, sized by `particleCounts`, and two vertex arrays for update and draw, recreated in `gpu.onRestored` (state back to zeros, so every particle respawns)
  - **`step(camera, drive)`**:
    - upload the `Frame` block, and `SPEC_IN` from `drive.bands` (× 255)
    - pass 4: `gpu.useProgram(update)`, bind the update vertex array of the current buffer, `gl.enable(gl.RASTERIZER_DISCARD)`, `bindBufferBase(TRANSFORM_FEEDBACK_BUFFER, 0, next)`, `beginTransformFeedback(POINTS)`, `drawArrays(POINTS, 0, n)`, `endTransformFeedback`
    - then restore the state rules, and swap the buffers
    - the spectrum pass, with `gpu.draw` into the `SPEC` pair (`rgba16f` when `caps.halfFloatTarget`, else `rgba8`), then swap
  - **`renderParticles()`**, called by `render()`:
    - pass 5: `gpu.useProgram(particles, { uOcc: OCC, uSpec: SPEC.read, uPalette })`, the draw vertex array, additive blend (`ONE, ONE`), `drawArrays(POINTS, 0, n)` into `LAYER`
    - pass 6: the same with the motes buffer, updated from `motes.project(...)`
    - then restore the state rules
  - **`readParticles()`** (debug): returns the state, and the `vDebug` capture made by a debug program built from `particles.draw.vert` with `transformFeedback: { varyings: ["vDebug"] }` and rasterizer discard
  - **`resize(w, h)`** also recomputes the counts and reallocates the state buffers
- [X] T146 [US8] Create `web-client/src/studio/visualizations/audioDunes/instance.js` (depends on T115, T138–T140, T145): `createAudioDunesInstance({ config, ctx, renderer, controller, gpu })`, exactly per [audio-dunes-module.md §8](./contracts/audio-dunes-module.md):
  - `step()`: `controller.pump()`, then `takeFrames(values)`, then `mapping.step`, `camera.advance`, `motes.step` with `ctx.rng`, and `renderer.step`
  - `render()`: `controller.pump()`, `renderer.render`, `controller.report({ levels })` every 30 renders, then `controller.endFrame()`
  - `update`, `reset`, `resize` and `pointer` per the contract; `setQuality` does nothing; `action` and `setPlaying` go to the controller
  - `destroy()`, and `handleUnrecovered()` → `ctx.requestRestart({ forceProcessor: true })`
  - `__debug` in non-production builds
- [X] T147 [US8] Create `web-client/src/studio/visualizations/audioDunes/index.js` (depends on T135, T146):
  - the declaration of [audio-dunes-module.md §2](./contracts/audio-dunes-module.md): id, name, the `howItWorks` text, flags, actions, the `palette` knob (`"dusk"` default, options `[DUSK_OPTION, ...VIVID_PALETTE_OPTIONS, ...PALETTE_OPTIONS]`), the hidden `demo` toggle, `presets: []` and the thumbnail recipe
  - `create()`: `openGpu(canvas, { need: ["webgl2"], ctx, onUnrecovered })`; with null, return `createDunesUnsupported(canvas, config, ctx)` (§14: a still sky gradient of the chosen palette drawn with the 2D canvas, the WebGL 2 message, `unsupported: true`, methods that do nothing, and `destroy()` clearing the message)
  - otherwise build the renderer, `createAudioController({ ctx, analysisGpu: gpu })` and the instance
- [X] T148 [US8] In `web-client/src/studio/catalog.js`, add the `audio-dunes` entry of [audio-dunes-module.md §1](./contracts/audio-dunes-module.md) directly after `audio-fluid` (depends on T147). `thumbnailFiles.test.js` fails until T150 is done.
- [X] T149 [US8] *(Done: tuned from screenshots of the real WebGL 2 pipeline (headless Chromium) at 320 × 240, 960 × 540 and 1440 × 900, against BP Figures 3c and 4; the `dusk` stops kept. The tuning also fixed the composite (SURF is premultiplied as stored, so it no longer darkens the crest lines), turned the main wave 15° (at 0° the far horizon became flat-topped mesas) and added `dustShare`, so small canvases keep the reference grain density.)* Tune by eye against BP Figures 3c and 4 (`dunes-glsl-architecture.pdf`, pages 4–5), with `npm run dev` and `/studio/audio-dunes` (depends on T148):
  - adjust `W_DIR`, `W_LEN`, `W_SPEED`, `LIGHT`, `CAMERA_HEIGHT`, `FOV_Y`, `HORIZON_FRAC` and `VIGNETTE` in `config.js`, and the `dusk` stops in `palettes.js`
  - write the final values into the `config.js` table of [audio-dunes-module.md §4](./contracts/audio-dunes-module.md), replacing "start:"
  - keep T127–T130 and T133 green; they do not depend on the tuned values
- [X] T150 [US8] *(Done: rendered and encoded by the same `renderThumbnail` and `thumbnailBlob` the `/studio/__thumbnails` page uses, in Chromium, and saved to `public/thumbs/audio-dunes.webp` (3.4 KB); `npm test` green, including the five files named.)* Make `web-client/public/thumbs/audio-dunes.webp` (320 × 240, at most 30 KB): run `npm run dev`, open `/studio/__thumbnails`, check the demo-drive picture, and press Save. Then `npm test` is green, including `thumbnailFiles.test.js`, `modules.contract.test.js`, `sweep.contract.test.js`, `quality.catalog.test.js` and `savedReplay.test.js` for the new module.
- [ ] T151 [US8] *(Partly done 2026-12-12, see measurements.md: rows 1, 2, 8 (within 3 s), 9 and 10 pass in the production build, and the settle time passes in the GPU test. Remaining: rows 3–7 with a voice, and SC-014/SC-015 on the reference laptop and phone.)* Validate [quickstart.md §4](./quickstart.md) rows 1–10, including `?gpu=off` (the WebGL 2 message within 3 s, SC-009), and [§6](./quickstart.md) items 3–4 (SC-014 frame rate and SC-015 response on the reference laptop and phone). Record the results in `specs/006-sync-audio-visual/measurements.md`.

**Checkpoint**: US8 is complete. Both visualizations in Sync Audio Visual react to the voice, analysed in the browser.

---

## Phase 13: Polish & Cross-Cutting Concerns (revision)

- [X] T152 [P] Update `README.md`:
  - 26 visualizations
  - Sync Audio Visual analyses the microphone in the browser (GLSL FFT on the graphics card, or the CPU), and needs no server; it has the audio-reactive fluid and dunes
  - the `/fft` row in the Endpoints table: "kept for other clients; the studio no longer uses it"
  - FFTW and ffmpeg are needed only for the server's tests and the parity fixture
- [X] T153 [P] Update `docs/adding-a-visualization.md` with a "WebGL 2 modules" section:
  - `openGpu(canvas, { need: ["webgl2"] })`
  - `program(…, { glsl: 300, transformFeedback, uniformBlocks })`, `useProgram`, `readbackAsync`, `blend: "under"`
  - the state rules after direct `gpu.gl` calls
  - shaders as `.glsl` files imported with `?raw`, and constants generated from one config
  - audio modules are exempt from the Animated sweep (`NO_SWEEP`)
- [X] T154 [P] Update `docs/deploy.md`: the studio does not use `/fft` any more (it stays deployed for other clients), and Deploy FFT now also runs `fftFixture.test.js`
- [ ] T155 *(Mostly done 2026-12-12, see measurements.md: `web-client` jsdom, GPU and build green; server `npm test` in WSL 73 pass, 1 skipped (no ffmpeg), and the 60 s memory soak failed once and passed when run again (unchanged server code); `REQUIRE_NATIVE=1` `fftProgram` and `fftFixture` 10/10. Remaining: `REQUIRE_NATIVE=1 npm test` with ffmpeg installed.)* Run the full suites in `server/` and `web-client/`, including `server/test/native/fftFixture.test.js`, and fix any failure:
  - `cd server && REQUIRE_NATIVE=1 npm test`, including `fftFixture.test.js`
  - `cd web-client && npm run test:all`
  - `cd web-client && npm run build`
  - confirm that the fluid simulation's and every other module's existing jsdom and GPU tests are unchanged and green (FR-030, SC-011)
- [ ] T156 Browser matrix, on current Chrome, Firefox and Safari (desktop) and on iOS Safari and Android Chrome. For both visualizations, check: the engine text in the Analysis panel, the reaction to voice, the dunes' picture and a recording. Record the results in `specs/006-sync-audio-visual/measurements.md`, with the fluid frame rate while reacting (SC-007) and the dunes' frame rate (SC-014).
- [X] T157 *(Done 2026-12-12 with Playwright on the production build. The tone was a WAV written by a script, since ffmpeg is not installed here, and the heap snapshot was taken through the DevTools protocol, as DevTools takes it. The store held 20 minutes in 17.78 MB; results in measurements.md.)* Dataset checks through the microphone, recorded in `specs/006-sync-audio-visual/measurements.md` (they replace T076):
  - feed a 1 kHz tone as the microphone through Chrome's fake capture device ([quickstart.md §7](./quickstart.md)), then press Download data
  - expect `sampleRate` 44100, `fftSize` 1024 and `hopSize` 512, timestamps stepping by 0.011610 s, `mid` near 1, `bass` and `treble` near 0, and an `engine` field
  - take a DevTools heap snapshot after a 20-minute session: the store must stay under 20 MB (SC-010)
  - record both in `specs/006-sync-audio-visual/measurements.md`
- [ ] T158 First-try check (SC-008): five people find the section and get the fluid or the dunes moving with their voice in under 60 s, without help. Record the times in `specs/006-sync-audio-visual/measurements.md`.
- [ ] T159 After Deploy web client, run [quickstart.md §9](./quickstart.md) on the deployed site, on desktop and on a phone:
  - no `/fft` request from the studio
  - both visualizations work
  - `wscat` still gets `/fft`'s `config` message

  Fill the remaining "Pending" rows of the revision table in `specs/006-sync-audio-visual/measurements.md`.

---

## Dependencies & Execution Order

### Phase dependencies

- **Phase 1 (Setup)**: no dependencies.
- **Phase 2 (Foundational)**: needs Phase 1 (T004, T007). Blocks US2–US6. **US1 does not need it.**
- **Phase 3 (US1)**: needs Phase 1 (T002, T005, T006). Can run in parallel with Phase 2.
- **Phase 4 (US2)**: needs Phase 2. Its automated tests use fakes, but its manual validation (T054) needs US1's server running locally.
- **Phase 5 (US3)**, **Phase 7 (US5)**, **Phase 8 (US6)**: need US2's `audioSession.js` core (T049) and `instance.js` (T050). They are independent of one another, but they edit the same two files, so run them one after another (or merge carefully).
- **Phase 6 (US4)**: needs US2 (T050–T051).
- **Phase 9 (Polish)**: after the stories you intend to ship.

### Key task dependencies

- T019 (fluid hook) → T046, T051
- T020 → T021
- T028, T029 → T031 → T032 → T033; T030 → T032
- T022 imports `server/src/audio/config.js` (T028)
- T036 (`deploy-fft.yml`) must have run once on the instance before T037's server deploy is useful in production (FR-012)
- T014–T018 → T049 → T050 → T051 → T052 → T053
- T047, T048 → T050
- T049 → T057, T068, T074; T050 → T058, T062, T069, T075; T073 → T074

### Within each story

Tests first (they must fail), then pure modules, then session and instance wiring, then the module and catalog, then manual validation.

### Revision phase dependencies (Phases 10–13)

- **Phase 10 (toolkit)**: no dependencies. It blocks US7 Part B (T118–T124) and all of US8. **US7 Part A does not need it.**
- **Phase 11 (US7)**:
  - Part A (T090–T117) can start at once, in parallel with Phase 10.
  - Part B (T118–T124) needs Phase 10 and Part A's `audioSession.js` (T112).
- **Phase 12 (US8)**:
  - It needs Phase 10, plus US7's session, controller and moved demo (T112, T114, T115). Its automated tests use fakes, so it can start as soon as those are done.
  - It uses the GLSL engine automatically once T122 is done; before that, the dunes analyse on the CPU, which is still a valid state to ship.
- **Phase 13 (Polish)**: after US7 and US8.

### Key task dependencies (revision)

- **Toolkit**: T086 → T087 → T089; T086–T089 → T121, T144
- **Analysis core**:
  - T104 → T105 (fixture) → T091, T092 and T102 can pass; T104 → T121 (self-test signal)
  - T107 → T108, T121 (tables)
  - T120 → T121 → T122; T102, T105 → T123
- **Session and controller**:
  - T093 → T094, T095
  - T103, T106–T111 → T112 → T113, T115
  - T114 → T115 → T116 → T117
- **Dunes**:
  - T134 → T140; T136 → T137, T138, T139
  - T141, T143 → T144; T142, T144 → T145
  - T115, T138–T140, T145 → T146 → T147 → T148 → T149 → T150 → T151

---

## Parallel Examples

### Phase 2 (foundation)

```bash
# Tests, all different files:
Task: "T008 resampler.test.js"   Task: "T009 features.test.js"   Task: "T010 syncClock.test.js"
Task: "T011 fftClient.test.js"   Task: "T012 fluid.inject.gpu.test.js"   Task: "T013 viewerContract/moduleContext tests"
# Implementations, all different files:
Task: "T014 resampler.js"  Task: "T015 features.js"  Task: "T016 syncClock.js"  Task: "T017 fftClient.js"  Task: "T018 capture.worklet.js"
```

### User Story 1 (server), alongside Phase 2

```bash
Task: "T022 native/fftProgram.test.js"  Task: "T023 audio.units.test.js"  Task: "T024 fft.protocol.test.js"  Task: "T026 site.test.js"
Task: "T028 audio/config.js"  Task: "T029 audio/reframer.js"  Task: "T030 audio/origin.js"  Task: "T034 site.js NOT_PAGES"
Task: "T035 test/manual scripts"  Task: "T038 setup-ec2.sh"  Task: "T039 nginx /fft"
```

### User Story 2

```bash
Task: "T041 mapping.test.js"  Task: "T042 demo.test.js"  Task: "T043 audioSession.test.js"  Task: "T044 instance.test.js"
Task: "T045 catalog count/order tests"  Task: "T046 audioFluid.gpu.test.js"
Task: "T047 mapping.js"  Task: "T048 demo.js"
```

### User Stories 3, 5, 6 (tests in parallel; implementations one after another because they share audioSession.js / instance.js)

```bash
Task: "T055 mic session tests"  Task: "T064 messages.test.js"  Task: "T065 failure session tests"  Task: "T071 featureStore.test.js"
Task: "T067 messages.js"  Task: "T073 featureStore.js"
```

### Phase 10 (toolkit), alongside US7 Part A

```bash
Task: "T084 toolkit.gpu.test.js additions"  Task: "T085 probe.gpu.test.js"  Task: "T086 context.js caps.webgl2"  Task: "T088 draw.js blend under"
# then, one after another (same toolkit core): T087 program.js → T089 index.js
```

### User Story 7, Part A (CPU engine, server-free studio)

```bash
# Tests, all different files (T094 and T095 after the T093 helper):
Task: "T090 framer.test.js"  Task: "T091 fftCpu.test.js"  Task: "T092 features parity"  Task: "T093 fakeGpuFft.js"
Task: "T096 syncClock.test.js"  Task: "T097 messages.test.js"  Task: "T098 featureStore.test.js"  Task: "T099 audioController.test.js"
Task: "T100 audioFluid instance.test.js"  Task: "T101 audioFluid config.test.js"  Task: "T102 server fftFixture.test.js"
# Pure modules, all different files:
Task: "T103 analysis/config.js"  Task: "T104 testSignal.js"  Task: "T106 framer.js"  Task: "T107 fftCpu.js"
Task: "T109 syncClock.js"  Task: "T110 featureStore.js"  Task: "T111 messages.js"
```

### User Story 7, Part B (GLSL engine)

```bash
Task: "T118 audioAnalysis.gpu.test.js"  Task: "T119 audioFluid.gpu.test.js"  Task: "T120 fftShaders.js"  Task: "T123 deploy-fft.yml step"
```

### User Story 8 (dunes)

```bash
# Tests, all different files:
Task: "T125 levels.test.js"  Task: "T126 dunes mapping.test.js"  Task: "T127 camera.test.js"  Task: "T128 config.test.js"
Task: "T129 motes.test.js"  Task: "T130 reference.test.js"  Task: "T131 dunes instance.test.js"  Task: "T132 catalog tests"  Task: "T133 audioDunes.gpu.test.js"
# First wave of implementation:
Task: "T135 dusk palette"  Task: "T136 config.js"  Task: "T141 shaders 1–3"  Task: "T142 shaders 4–6"  Task: "T143 composite/present/spectrum"
# Second wave (after T134 and T136):
Task: "T137 reference.js"  Task: "T138 camera.js"  Task: "T139 motes.js"  Task: "T140 dunes mapping.js"
```

### Phase 13 (polish)

```bash
Task: "T152 README.md"  Task: "T153 adding-a-visualization.md"  Task: "T154 deploy.md"
```

---

## Implementation Strategy

### MVP first

1. Phase 1 (Setup).
2. **Phase 3 (US1)**, the server, in parallel with **Phase 2** (studio foundation).
3. **STOP and VALIDATE US1**: quickstart §2. Run "Deploy FFT", then deploy the server. `/fft` is now usable by any client.
4. **Phase 4 (US2)**: the section, the module and file playback in sync.
5. **STOP and VALIDATE US2**: quickstart §3–§4. Deploy the web client. **This is the MVP.**

### Incremental delivery after the MVP

6. US3 (microphone) → validate → deploy.
7. US5 (failure messages) → validate → deploy. Recommended before wide sharing, because the section depends on the server.
8. US4 (tuning and presets) → validate → deploy.
9. US6 (download data) → validate → deploy.
10. Phase 9 (polish, matrix, first-try check, docs).

### Parallel team strategy

- Developer A: Phase 3 (US1 server, workflows, nginx).
- Developer B: Phase 2, then Phase 4 (US2).
- After US2: one developer takes US3 → US5 → US6 in sequence (same files), and another takes US4 tuning and Phase 9 docs.

### Revision (2026-12-12): MVP first, then the GPU, then the dunes

1. **US7 Part A (T090–T117)**, in parallel with **Phase 10 (T084–T089)**.
2. **STOP and VALIDATE (T117)**: with the server stopped, the fluid works on the CPU engine, parity with `fft.c` is proven, and no `/fft` request is made. Deploy the web client. **This is the revision's MVP.**
3. **US7 Part B (T118–T124)**: the GLSL engine. Validate (T124), then deploy. The readout now says `GPU (GLSL)` where the device allows.
4. **US8 (T125–T151)**: the dunes. The renderer (T136–T145) can be built and GPU-tested with the demo drive while Part B is in progress. Validate (T151), then deploy.
5. **Phase 13 (T152–T159)**: docs, full suites, browser matrix, dataset checks, first-try check, deployed site.

With several developers:
- Developer A: Phase 10, then US7 Part B (the GLSL engine).
- Developer B: US7 Part A (the MVP), then T134 (`levels.js`).
- Developer C: the dunes renderer (T136–T145) once Phase 10 lands, then the module (T146–T151) once T115 is done.

---

## Notes

- Do not modify `fft.c` in this feature. Any future change to it ships only through `.github/workflows/deploy-fft.yml`.
- [P] = different files and no dependency on an unfinished task. [USn] maps each task to spec.md's user stories.
- Commit after each task or logical group. Every checkpoint leaves `npm test` green in both packages, except between T052 and T053 (catalog picture pending).
- `measurements.md` collects the numbers the PR must quote: server latency (server task acceptance), sync offset (SC-003), mic latency (SC-004), memory (SC-005, SC-010), frame rate (SC-007) and first-try times (SC-008).

**Revision notes (Phases 10–13)**:
- Do not modify `fft.c` or `server/src/**`. Regenerate the parity fixture (T105) only when `fft.c` changes on purpose, and commit both fixture files with that change.
- The fluid's behaviour must not change. `audioFluid/mapping.test.js` passes **unchanged** through the `levels.js` extraction (T134), and the fluid's GPU test keeps its three checks (T119).
- Tune by eye only in T149, in `config.js` and the `dusk` stops. The jsdom and GPU tests must not depend on the tuned values.
- Every checkpoint leaves `npm test` green in `web-client/` (plus `npm run test:gpu` after GPU tasks), except between T148 and T150 (the dunes' catalog picture is pending).
- `measurements.md` gains the revision's numbers: parity (SC-012), latency on each engine (SC-004), GPU and main-thread cost (SC-013), the dunes' frame rate and response (SC-014, SC-015), and no `/fft` traffic (SC-016).
