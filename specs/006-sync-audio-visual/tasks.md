---

description: "Task list for Sync Audio Visual: server-side FFTW audio analysis driving the fluid simulation"
---

# Tasks: Sync Audio Visual — server-side FFTW audio analysis driving the fluid simulation

**Input**: Design documents from `specs/006-sync-audio-visual/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Requested. SC-011 requires automated tests for every new piece, and plan.md / research R17 define them. Test tasks come first in each phase and must fail before their implementation tasks are done.

**Organization**: Tasks are grouped by user story (spec.md), so each story can be built and checked on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1 to US6)
- Paths are relative to the repository root: `server/`, `web-client/`, `.github/`, `deploy/`, `docs/`, and `fft.c` at the root

## Fixed facts every task relies on

- **The FFTW program is the user's `fft.c` at the repository root, used unchanged.** N = 1024, hop = 512, 513 bins, 2052 bytes per spectrum, symmetric Hann, raw magnitudes, no arguments, and half a window of zeros at the start (so frame `f`'s window centre is sample `f·512`). Do **not** edit `fft.c` in this feature. Only `.github/workflows/deploy-fft.yml` builds or installs it on the server, at `/var/www/brain-harness/fft/fft`. Build it everywhere with `cc -O2 -Wall -Wextra -o fft fft.c -lfftw3f -lm`, never with `-std=c11` ([contracts/fft-program.md](./contracts/fft-program.md)).
- **Browser scaling of raw magnitudes**: `m_k = raw_k · 4/1023` for `0 < k < 512`, and `raw_k · 2/1023` for `k = 0` and `k = 512` ([contracts/feature-dataset.md](./contracts/feature-dataset.md)).
- **Timestamps**: `(f·512 + droppedSamplesBefore(f)) / 44100`. This is the window centre, and 0 for the first frame ([research R11](./research.md#r11-keeping-sound-and-picture-in-sync)).
- **Server tests** use `node:test` (`cd server && npm test`). **Web tests** use Vitest + jsdom (`cd web-client && npm test`). **GPU tests** use `npm run test:gpu` (headless Chromium).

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
  - in production: run "Deploy FFT" once, then the server deploy, then `wscat` against `wss://visualization-playground.space/fft?format=pcm` ([quickstart.md §7](./quickstart.md))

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
- [ ] T053 [US2] Make `web-client/public/thumbs/audio-fluid.webp` (320×240, ≤ 30 KB): run `npm run dev`, open `http://localhost:5173/studio/__thumbnails`, check the demonstration-pulse picture, and press Save. Then `npm test` is green, including `thumbnailFiles.test.js`, `modules.contract.test.js`, `sweep.contract.test.js`, `quality.catalog.test.js` and `savedReplay.test.js` for the new module.
- [ ] T054 [US2] Validate with the server from US1 running: [quickstart.md §3](./quickstart.md) rows 1–10 and 13, then the §4 sync measurement (median |offset| ≤ 50 ms after 2 s, also with 150 ms added round trip). Record the results in `specs/006-sync-audio-visual/measurements.md`. Run `npm run build && npm run preview` and confirm the worklet asset loads in the production build (research R9). If it does not, switch the import to Vite's `?worker&url`.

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
- [ ] T059 [US3] Validate: [quickstart.md §3](./quickstart.md) rows 11–12 on desktop Chrome and a phone over https, plus [§6](./quickstart.md) (Chrome fake capture device with `click.wav`). Record the p95 latency in `specs/006-sync-audio-visual/measurements.md` (SC-004: < 200 ms).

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
- [ ] T063 [US4] Tune by ear, on three contrasting tracks (an electronic track, an acoustic track, speech), the defaults and presets in `web-client/src/studio/visualizations/audioFluid/index.js` and the mapping constants in `mapping.js` (surge radius, orbit radius, sparkle size, Auto release), keeping them within the contract's ranges. Update [data-model.md §3.1–3.2](./data-model.md) if any value changes, and keep T041/T061 green.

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
- [ ] T070 [US5] Validate `specs/006-sync-audio-visual/quickstart.md` §5 row by row, confirm each message appears within 3 s (SC-009), and record the results in `specs/006-sync-audio-visual/measurements.md`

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
- [ ] T076 [US6] Validate per this phase's Independent Test using the quickstart's 1 kHz `ffmpeg` command written to a `.wav` file; also check memory at a 20-minute mic session (DevTools heap snapshot: store < 20 MB, SC-010). Record both in `specs/006-sync-audio-visual/measurements.md`.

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
- [ ] T080 Run the full suites in `server/` and `web-client/` and fix any failure: `cd server && REQUIRE_NATIVE=1 npm test`; `cd web-client && npm run test:all`; `cd web-client && npm run build`. Confirm the fluid simulation's existing jsdom and GPU tests are unchanged and green (FR-030, SC-011).
- [ ] T081 Check the browser matrix: [quickstart.md §3](./quickstart.md) rows 1–4 and 11 on current Chrome, Firefox and Safari (desktop) and on iOS Safari and Android Chrome. Record the results in `specs/006-sync-audio-visual/measurements.md`, together with the fluid frame rate while reacting (SC-007: ≥ 50 fps Auto on the laptop, ≥ 30 fps Low on the phone).
- [ ] T082 Run the first-try check (SC-008): five people find the section and get the fluid moving to a song in under 60 s without help. Record the times in `specs/006-sync-audio-visual/measurements.md`.
- [ ] T083 Run [quickstart.md §7](./quickstart.md) on the deployed site after Deploy FFT, Deploy server and Deploy web client have all run. Then update the stale note 2 in `specs/006-sync-audio-visual/checklists/requirements.md`, which still mentions a 2048 default, to say the FFT size is fixed at 1024 by `fft.c`.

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

---

## Notes

- Do not modify `fft.c` in this feature. Any future change to it ships only through `.github/workflows/deploy-fft.yml`.
- [P] = different files and no dependency on an unfinished task. [USn] maps each task to spec.md's user stories.
- Commit after each task or logical group. Every checkpoint leaves `npm test` green in both packages, except between T052 and T053 (catalog picture pending).
- `measurements.md` collects the numbers the PR must quote: server latency (server task acceptance), sync offset (SC-003), mic latency (SC-004), memory (SC-005, SC-010), frame rate (SC-007) and first-try times (SC-008).
