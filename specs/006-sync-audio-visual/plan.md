# Implementation Plan: Sync Audio Visual — server-side FFTW audio analysis driving the fluid simulation

**Branch**: `006-sync-audio-visual` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-sync-audio-visual/spec.md`

## Summary

The browser streams audio to the server. An FFTW program on the server turns it into spectra and streams them back. The browser derives timestamped features, and a new first section of the Visualization Studio, **Sync Audio Visual**, shows them through the existing fluid simulation.

1. **Server: `/fft` WebSocket + FFTW program** (Story 1). This is the server task "Audio ingest → FFTW process" as written. Fastify gets `@fastify/websocket`. Each connection spawns `fft`, the user's own `fft.c` (kept unchanged at the repository root: N 1024, hop 512, symmetric Hann, FFTW r2c, raw magnitude, flush per frame), plus `ffmpeg` in `encoded` mode. The compiled program is built and installed on the server only by its own GitHub Action (`deploy-fft.yml`), at `/var/www/brain-harness/fft/fft`. Pipe output is re-framed into `BINS × 4`-byte binary messages. It drops rather than queues, and one idempotent cleanup leaves no orphans. Three additions, each recorded with its reason: `hopSize`, `window` and `magnitude` in the handshake; `drop` notices, so timestamps stay exact; and origin, payload, PCM-length and idle limits.
2. **Browser: audio pipeline** (Stories 2, 3, 6). An AudioWorklet captures the file (played in the page) or the microphone. The main thread resamples to the server's rate and sends one hop per message. A pure feature extractor computes bass, mid, treble, a 32-band spectrum, power, centroid and onset from each spectrum. A sync clock maps every frame to the moment its audio is heard: for files, a small, self-adjusting delay is put on the heard audio, so picture and sound line up. Every frame is kept as the "stored feature dataset", downloadable as JSON in the request's format.
3. **Studio: the section and the visualization** (Stories 2–5). A new category, listed first, with one module, "Audio-reactive fluid". It wraps the existing fluid solver through a small hook (`inject(splats)`, optional opening scene) and maps features to splats: bass surges, a mid swirl, treble sparks, and colour from the centroid. It has knobs, presets, a demonstration pulse when no source is active, and plain messages for every failure. The studio shell gains two optional hooks, so Play and Pause control the audio too.

Decisions and evidence: [research.md](./research.md) (R1–R18).

## Technical Context

**Language/Version**: JavaScript ES2022 modules (Node.js 22 server; browser client with JSX); **C** (gcc default GNU mode) for the user's FFTW program `fft.c`, unchanged; GLSL unchanged

**Primary Dependencies**:
- Server: Fastify 5 (existing). **New: `@fastify/websocket` ^11.3** (pulls in `ws` 8).
- System packages (new): **FFTW 3 single precision** (`libfftw3-dev`) and a C toolchain (`build-essential`), installed by the Deploy FFT action on the host and on its runner; **ffmpeg** (encoded mode and test audio), installed by the server setup and deploy.
- Client: **no new dependencies**. It uses Web Audio, AudioWorklet and WebSocket from the browser.

**Storage**: No server storage. Client: the feature dataset in memory per session (≤ 20 min, about 16 MB); knob values through the existing share-link, saved-item and export formats (no format change).

**Testing**:
- Server: `node --test` (existing runner). Protocol tests through `app.injectWS` with a fake analysis program. Native tests with the real `fft` and `ffmpeg`: they skip locally when the tools are missing, and **must** run in CI (`REQUIRE_NATIVE=1`).
- Client: Vitest + jsdom (existing) for every pure module and for the session against browser-API stubs. The existing contract tests pick up the new module. The GPU project (existing) gets one new file.
- Manual and optional automated end-to-end runs: [quickstart.md](./quickstart.md).

**Target Platform**: Linux server (Ubuntu on EC2, x86-64 or ARM64; the program is built on the host) behind nginx with TLS. Current Chrome, Edge, Firefox and Safari on desktop and mobile (AudioWorklet, WebGL as for the fluid). The microphone needs https.

**Project Type**: Web application (`server/` + `web-client/`) plus one native command-line program (`fft.c` at the repository root, deployed by its own action)

**Performance Goals**:
- Sync (SC-003): file playback lines up within 50 ms (median) after 2 s, on round trips up to 150 ms.
- Microphone (SC-004): sound to visible reaction < 200 ms p95 on round trips up to 100 ms. The server's share is < 60 ms.
- Fluid frame rate unchanged from feature 005 (SC-007): ≥ 50 fps Auto on the reference laptop, ≥ 30 fps Low on the reference phone. The mapping caps splats at 12 per step.
- Server: 16 concurrent listeners, flat memory under 10× real-time input (SC-005).
- Bandwidth per listener: about 1.4 Mbit/s up and 1.4 Mbit/s down (2052-byte spectra, 86 per second; research R2).

**Constraints**:
- Every binary message is exactly `frameBytes`. Text messages are control only. Low latency over completeness: drop, never queue without bound.
- No orphaned processes after any disconnect, crash or child failure. Broken pipes never throw.
- All analysis is on the server (FR-016). The browser does no FFT.
- The fluid simulation's behaviour and tests are unchanged. Every existing visualization, share link, saved item and test is unaffected. The rest of the studio works without the server.
- Module rules from features 003–005: no `Math.random` (use `ctx.rng`). The step reads no clock directly: the audio clock enters only as a queued input, through `session.takeDue()`, which tests replace with fixtures. `create()` starts no audio or network activity.

**Scale/Scope**:
- 1 C program (the user's `fft.c`, 45 lines, unchanged) and its own deploy workflow.
- 4 new server modules and 1 route.
- 7 new client audio modules (one a worklet), 1 new visualization module (4 files), and a small change to `fluid/gpu.js`.
- 2 optional shell hooks.
- About 14 new test files (server 4, client 9, GPU 1) plus 3 manual scripts.
- Deploy changes in 5 files (new `deploy-fft.yml`, `deploy-server.yml`, setup script, nginx, `.gitignore`).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is still the unfilled template (every principle is a placeholder such as `[PRINCIPLE_1_NAME]`), so it defines no gates. As in features 003–005, the project's working conventions are used as the gate instead:

| Convention (from 003–005) | Status |
|---|---|
| Tests accompany every change, including the module contract tests | ✓ Each new piece has tests (research R17). The server task's test plan is automated. |
| The studio works without the server | ⚠ Kept for every existing visualization and the catalog (FR-030). The new visualization needs the server **by the request's design** (FR-016). It shows a clear message when the server is missing. Justified below. |
| The Playground's behaviour and tests are unchanged | ✓ Not touched |
| Every dependency added is justified | ✓ See Complexity Tracking |
| Modules: no `Math.random`, no clock in a step, pure kernels | ✓ `features`, `mapping`, `demo`, `resampler` and `syncClock` are pure. The clock is an injected input. |
| Existing pictures, links and saved items unchanged | ✓ Additive only. The fluid change is opt-in (`opening`, `inject`). |

**Result**: PASS (pre-research), with one justified exception.

**Re-check after design**: PASS (re-checked after the 2026-12-03 clarification: the user's `fft.c`, a separate deploy action, and the binary at `/var/www/brain-harness/fft/fft`). The design adds one server dependency, the user's native program with its system packages and its own deploy action, protocol additions to the server task, and two optional shell hooks. Each is listed below with its reason. Nothing changes a stored format or an existing module's behaviour.

## Project Structure

### Documentation (this feature)

```text
specs/006-sync-audio-visual/
├── spec.md                       # /speckit-specify output (written during this planning run: there was no spec yet)
├── plan.md                       # This file
├── research.md                   # Phase 0: decisions R1–R18
├── data-model.md                 # Phase 1: server config/session, client session/clock/features/store, knobs, presets, actions
├── quickstart.md                 # Phase 1: build, automated tests, the server task's test plan, studio walkthrough, sync measurement
├── contracts/
│   ├── fft-websocket.md          # /fft: admission, handshake, spectra, drop notices, close codes, cleanup
│   ├── fft-program.md            # fft.c as it is (verified), the browser-side scaling, the Deploy FFT action, program tests
│   ├── feature-dataset.md        # feature definitions, known answers, the downloadable JSON
│   ├── audio-client.md           # worklet, resampler, fftClient, syncClock, audioSession, failure messages
│   └── audio-fluid-module.md     # catalog section, module, fluid hook, mapping, demo, shell hooks, GPU test
├── checklists/requirements.md    # spec quality checklist
└── tasks.md                      # Phase 2 output (/speckit-tasks — NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
.gitignore                                   # + /fft  (the locally built binary; fft.c stays tracked)
fft.c                                        # ADDED (the user's program, unchanged): the only source of the server's binary
.github/workflows/deploy-fft.yml             # NEW: on fft.c changes or manual run: build + test on runner → compile on EC2
                                             #      → check there → atomic swap of /var/www/brain-harness/fft/fft (keeps fft.prev)
.github/workflows/deploy-server.yml          # CI: apt libfftw3-dev ffmpeg; throwaway fft build in $RUNNER_TEMP; REQUIRE_NATIVE=1 npm test
                                             # EC2: install ffmpeg if missing; .env gets FFT_BIN=/var/www/brain-harness/fft/fft;
                                             #      never compiles or touches /var/www/brain-harness/fft
deploy/setup-ec2.sh                          # + ffmpeg; mkdir /var/www/brain-harness/fft; "run Deploy FFT once"
deploy/nginx-brain-harness.conf              # + location = /fft  (Upgrade/Connection headers, 120 s timeouts, no buffering)
README.md, docs/deploy.md                    # prerequisites, /fft endpoint, settings, 25 visualizations
docs/adding-a-visualization.md               # + setPlaying / ctx.requestPlay
server/
├── package.json                             # + @fastify/websocket ^11.3; "build:fft": "cd .. && cc -O2 -Wall -Wextra -o fft fft.c -lfftw3f -lm"
├── .env.example                             # + SAMPLE_RATE, MAX_CONNECTIONS, IDLE_TIMEOUT_MS, FFT_BIN, FFMPEG_BIN (FFT size/hop are constants)
├── src/
│   ├── app.js                               # register @fastify/websocket first; fftRoutes; buildApp({ audio }) for test injection
│   ├── audio/
│   │   ├── config.js                        # NEW: env → AudioConfig, validated; FFT_SIZE 1024 / HOP_SIZE 512 / FRAME_BYTES 2052 constants (= fft.c)
│   │   ├── reframer.js                      # NEW: pure re-framing
│   │   ├── origin.js                        # NEW: pure origin rule
│   │   └── fftSession.js                    # NEW: spawn, pipes, drop + notices, reframe + send, idle timer, cleanup
│   └── routes/
│       ├── fft.js                           # NEW: GET /fft (websocket): admission, registry, onClose cleanup
│       └── site.js                          # NOT_PAGES += fft$
└── test/
    ├── helpers/fakeFft.js                   # NEW: stands in for the binary (fixed-size frames per hop)
    ├── helpers/audio.js                     # NEW: sine/click generators, peak bin, ws client helpers, pgrep helper
    ├── audio.units.test.js                  # NEW: reframer, config, origin
    ├── fft.protocol.test.js                 # NEW: handshake, sizes, close codes, drops, idle, cap, cleanup (fake binary)
    ├── native/fftProgram.test.js            # NEW: fft.c checklist (contracts/fft-program.md); Node built-ins only, also run by deploy-fft.yml
    ├── native/fftRoute.test.js              # NEW: server task test plan 2–6 against the real binary
    ├── manual/{pcmTone,encodedFile,crowd}.js# NEW: quickstart scripts (not *.test.js, so not run by npm test)
    └── site.test.js                         # + plain GET /fft is not the HTML page
web-client/
├── vite.config.js                           # proxy "/fft" → ws://127.0.0.1:3000, ws: true
├── public/thumbs/audio-fluid.webp           # NEW (made on /studio/__thumbnails)
└── src/
    ├── studio/
    │   ├── catalog.js                       # + "sync-audio-visual" category first; + "audio-fluid" entry
    │   ├── core/moduleContext.js            # + requestPlay (onPlayRequest)
    │   ├── components/Viewer.jsx            # setPlaying on Play/Pause; onPlayRequest → play
    │   ├── audio/                           # NEW (contracts/audio-client.md, feature-dataset.md)
    │   │   ├── capture.worklet.js
    │   │   ├── resampler.js
    │   │   ├── fftClient.js
    │   │   ├── syncClock.js
    │   │   ├── features.js
    │   │   ├── featureStore.js
    │   │   └── audioSession.js
    │   └── visualizations/
    │       ├── fluid/gpu.js                 # + { opening } option, inject(splats)
    │       └── audioFluid/                  # NEW (contracts/audio-fluid-module.md)
    │           ├── index.js
    │           ├── instance.js
    │           ├── mapping.js
    │           └── demo.js
    └── __tests__/
        ├── helpers/audioStubs.js            # NEW: fake AudioContext, AudioWorkletNode, getUserMedia, WebSocket, <audio>
        ├── studio/audio/{features,resampler,syncClock,featureStore,fftClient,audioSession}.test.js   # NEW
        ├── studio/audioFluid/{mapping,demo,instance}.test.js                                           # NEW
        ├── studio/viewerContract.test.jsx   # + setPlaying / requestPlay
        ├── studio/studio.test.jsx           # 24 → 25 cards; first section is Sync Audio Visual
        ├── openGraph.test.js                # 24 → 25
        └── gpu/audioFluid.gpu.test.js       # NEW
```

**Structure Decision**: Web application with a native helper. The server work follows the server task's reference sketch, split into pure, testable parts under `server/src/audio/`, plus one thin route. The C program is the user's `fft.c` at the repository root. Only its own action builds it, on the host where it runs, into a folder no other deploy touches. On the client, the audio pipeline is framework-free under `src/studio/audio/`, kept apart from the visualization so it can be tested without React or WebGL. The visualization is an ordinary studio module in a new category, so the catalog, search, link previews, full screen, recording, presets and share links all work with no new shell code beyond two optional hooks.

## Delivery Order

The order for `/speckit-tasks`. Each step ends green (`npm test` in both packages) and can ship on its own.

| Step | Content | Stories | Notes |
|---|---|---|---|
| 0 | `fft.c` at the root (done: added unchanged and verified); `native/fftProgram.test.js`; `build:fft`; `.gitignore`; `deploy-fft.yml`, run once to install `/var/www/brain-harness/fft/fft` | 1 | The server task says "verify before wiring up": the program is proven and deployed on its own first |
| 1 | `audio/config`, `reframer`, `origin`, `fftSession`; `routes/fft.js`; register `@fastify/websocket`; `site.js`; fake-binary protocol tests; then `native/fftRoute.test.js` (test plan 2–6) and the latency measurement | 1 | Story 1 is complete here, and the endpoint can be used by any client |
| 2 | Server deploy: `deploy-server.yml` (CI throwaway build + `REQUIRE_NATIVE`, `FFT_BIN` in `.env`, ffmpeg), `setup-ec2.sh`, nginx `/fft`, `.env.example`, `docs/deploy.md`; check with `wscat` on the live site | 1 | Needs Step 0's action to have run. Must land before the studio part reaches production (FR-012). |
| 3 | Client pipeline: `resampler`, `features`, `featureStore`, `syncClock`, `fftClient`, `capture.worklet`, `audioSession`; Vite `/fft` proxy | 2, 3, 6 | All tested in jsdom with stubs. Check the worklet asset in `npm run build` / `preview` (research R9). |
| 4 | `fluid/gpu.js` hook; `audioFluid` (mapping, demo, instance, index); catalog section; shell hooks (`setPlaying`, `requestPlay`); test count updates | 2 | **MVP**: play a file, fluid in sync |
| 5 | Microphone path, failure messages and "Try again" | 3, 5 | |
| 6 | Knob and preset tuning by ear; "Download data" | 4, 6 | |
| 7 | Thumbnail; GPU test; quickstart pass, including the sync measurement (SC-003) and the 5-person first-try check (SC-008); README and docs | all | |

Steps 0–2 (server) and Step 3 (client pipeline) are independent and can proceed in parallel. Step 4 needs both.

## Complexity Tracking

No constitution principles exist to violate. These additions carry cost and are listed so they are chosen deliberately:

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| Server dependency `@fastify/websocket` | FR-001: a WebSocket route on the existing Fastify server | Raw `ws` with hand-written upgrade handling duplicates the official plugin, and loses its socket cleanup on `app.close()` and its `injectWS` test helper |
| The user's C program, its system packages (FFTW, compiler, ffmpeg), and its own deploy action | The request's FFTW process; the user's rule that the compiled program changes only through a separate action; ffmpeg for `encoded` mode | A JavaScript or WebAssembly FFT contradicts the request. Building in the server deploy was rejected by the user. A committed binary risks the wrong CPU architecture (research R8). |
| One visualization that needs the server (exception to "the studio works without the server") | FR-016: the analysis must be the server's FFTW | A browser `AnalyserNode` fallback would hide server failures and contradict the request. Mitigated: clear messages, and nothing else depends on it (FR-027, FR-030). |
| Protocol additions to the server task: `hopSize` and friends in the handshake, `drop` notices, origin/payload/PCM-length/idle limits, close 1011 | Exact timestamps for sync (research R5); a public endpoint that starts processes needs guards (R6) | A frame-index header breaks the fixed `FRAME_BYTES` rule. No guards would leave a 100 MiB payload limit and let any website use the slots. |
| Shell hooks `setPlaying` and `ctx.requestPlay` | FR-024: the studio's Pause and Play must control the music | Module-only audio buttons would give two Pause controls that can disagree |
| `fluid/gpu.js` gains `{ opening }` and `inject()` | Reuse the solver unchanged (R14) | Copying the solver means two to keep in step. Synthetic pointer events cannot size splats. |
| A `DelayNode` on the heard audio, which self-adjusts | SC-003: sound and picture in sync | No delay leaves the picture 60–250 ms late, visibly behind the beat |
