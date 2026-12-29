# Implementation Plan: Sync Audio Visual — in-browser audio analysis (GLSL FFT, CPU fallback) driving the fluid and the dunes

**Branch**: `006-sync-audio-visual` | **Date**: 2026-12-12 (revision of the 2026-12-03 plan) | **Spec**: [spec.md](./spec.md)

**Input**: the feature specification in `specs/006-sync-audio-visual/spec.md`, revised on 2026-12-12: Clarifications Session 2026-12-12, Stories 7 and 8, FR-031 to FR-045 and SC-012 to SC-016. The blueprint is `dunes-glsl-architecture.pdf` at the repository root.

## Summary

**Already built** (Steps 0–7 of the 2026-12-03 plan, commits `55de9d6` to `fb627e5`):
- the server's `/fft` WebSocket, which runs the user's `fft.c` (FFTW), and its own deploy action;
- the browser audio pipeline: capture worklet, resampler, features, voice detector, sync clock and stored dataset;
- the "Audio-reactive fluid", in the new first catalog section, Sync Audio Visual.

**What this revision changes** (the user's choices of 2026-12-12):

1. **The analysis moves into the browser** (Story 7). The studio stops sending audio to `/fft`. The page cuts the 44.1 kHz stream into `fft.c`'s windows (1024 samples every 512, the first one half zeros) and analyses them with one of two engines:
   - **The GLSL engine** (`audio/analysis/fftGpu.js`) runs a radix-2 Stockham FFT as 10 render passes on the visualization's own WebGL 2 context.
     - Every window waiting at a frame becomes one row of the same textures.
     - The Hann window is applied in the first pass, and a magnitude pass packs 4 bins per texel.
     - An asynchronous read-back (a pixel-pack buffer and a fence) brings the spectra back on the next display frame.
     - Twiddles and the window come from tables computed in double precision on the CPU.
   - **The CPU engine** (`audio/analysis/fftCpu.js`) is an iterative radix-2 FFT in JavaScript. It runs when the GLSL engine is unavailable, fails its self-test or loses its context, and when the GPU has not taken a window within 100 ms (a hidden tab). It is also the reference that the GLSL engine is tested against.
   - **A dispatcher** (`analyser.js`) emits spectra strictly in window order, each once, whichever engine made them.
   - Both engines output `fft.c`'s raw magnitudes, so `features.js`, the voice detector, the sync clock and the dataset do not change. Parity is proven against a committed fixture of `fft.c`'s real output.
2. **A second visualization, "Audio-reactive dunes"** (Story 8), built from the blueprint's WebGL 2 passes:
   - columns → horizon → surface;
   - particles moved by transform feedback;
   - point sprites hidden by the horizon;
   - motes simulated on the CPU;
   - the terrain composited under the particles.

   Two studio additions:
   - The sky gradient and the vignette are drawn on the canvas, because recordings and the catalog picture capture only the canvas.
   - A small GLSL pass smooths the voice's 32-band spectrum into a texture that the dust reads.

   The voice, through the fluid's detector, drives flight speed, dust lift and bursts, glint sparkle, dune swell and palette position.
3. **Shared pieces**:
   - The session, actions and readouts of the fluid's instance move into `audio/audioController.js`, used by both visualizations.
   - The level-following helpers move into `audio/levels.js`.
   - The GPU toolkit gains GLSL ES 3.00 programs with transform feedback, an asynchronous read-back, a `webgl2` capability and an "under" blend.

**Unchanged**:
- The server (`/fft`, `fft.c`, Deploy FFT, nginx) stays as it is for other clients, as the user chose. The studio's now-unused client for it (`fftClient.js`) is removed.
- The fluid's mapping from features to splats stays a CPU control layer (at most 12 splats per step), because its forces and ink are already applied by the fluid's GLSL passes (research R27).

Decisions and evidence: [research.md](./research.md), R1–R18 (2026-12-03) and **R19–R30 (this revision)**.

## Technical Context

**Language/Version**:
- JavaScript ES2022 modules (browser client with JSX; the Node.js 22 server is unchanged).
- **GLSL ES 3.00** (new: the FFT and the dunes) alongside GLSL ES 1.00 (the existing fluid and toolkit, unchanged).
- C (`fft.c`, unchanged, server only).

**Primary Dependencies**:
- Client: **no new dependencies**. It uses Web Audio (AudioWorklet) and WebGL 2: `EXT_color_buffer_float` for the GLSL engine, and transform feedback, `gl_VertexID` and uniform blocks for the dunes. The dunes' shaders are `.glsl` files imported with Vite's built-in `?raw` suffix, as in the blueprint.
- Server: unchanged (Fastify 5, `@fastify/websocket`, FFTW, ffmpeg). Its native tests gain one check of the committed parity fixture.

**Storage**: unchanged. The dataset export gains one field, `engine` (additive, so the format stays `sync-audio-visual/features@1`).

**Testing**:
- **jsdom (Vitest)**:
  - framer;
  - CPU engine against the `fft.c` fixture;
  - dispatcher (order, CPU takeover, context loss, all against a fake GLSL engine);
  - session without a WebSocket, controller, levels;
  - the dunes' mapping, camera, config, motes and CPU reference;
  - both instances with fakes.
- **GPU suite (Vitest browser mode, headless Chromium on SwiftShader)**:
  - GLSL engine against the CPU engine: every fixture frame, in batches of 1–32 rows;
  - read-back order, self-test, context loss and restore, WebGL 1 forced → CPU engine;
  - dunes passes against the CPU reference, particle occlusion, NaN-free state, response to the drive, loss and restore;
  - the fluid's test with the new session stub;
  - toolkit additions.
- **Server (`node --test`)**: `native/fftFixture.test.js` checks that the committed fixture equals `fft.c`'s output. CI runs it with `REQUIRE_NATIVE=1`.
- **Manual**: [quickstart.md](./quickstart.md).

**Target Platform**:
- Current Chrome, Edge, Firefox and Safari, on desktop and mobile.
- The GLSL engine needs WebGL 2 and `EXT_color_buffer_float`. The dunes need WebGL 2. The fluid needs what it needed before (WebGL 1 or 2 with half-float targets).
- The microphone needs https.
- **The studio no longer needs the server**: the site can be served as static files (SC-016).

**Project Type**: web application. `web-client/` changes; `server/` gains one test and one manual script.

**Performance Goals**:
- **Microphone latency** (SC-004): under 100 ms p95 on either engine. The GLSL engine adds at most 2 display frames (one for the fence, one if a frame was just missed).
- **GLSL engine** (SC-013): at most 0.3 ms of GPU time per frame (11 draws over at most 32 × 1024 texels).
- **Main thread** (SC-013): at most 0.5 ms per frame for either engine. The CPU FFT costs about 20–50 µs per window, at 86 windows per second.
- **Fluid**: frame rate unchanged (SC-007).
- **Dunes** (SC-014): at least 50 fps on the reference laptop and at least 30 fps on the reference phone. The blueprint measured 0.55–1.08 ms of GPU time per frame (Apple M2, 1440×900 to 2560×1440). The studio adds one full-screen pass and a 32-texel pass.
- **Parity** (SC-012): for every bin, `|Δ| ≤ 1e-3 + 1e-4·|ref|` on the raw scale, where a full-scale sine reads 255.75.

**Constraints**:
- Spectra reach `features.js` in order, exactly once, with no gap when the engine switches.
- An engine runs on the visualization's own GL context, because contexts cannot share textures. It leaves the GL state as the toolkit's `draw()` expects: no PBO, vertex array or transform feedback bound, and `RASTERIZER_DISCARD` off.
- Module rules from features 003–006 apply:
  - no `Math.random`;
  - no clock in a step (steps are a fixed 1/60 s);
  - `create()` starts no audio and no analysis;
  - without WebGL (jsdom), `create()` returns the unsupported instance;
  - `render()` changes no simulation state.
- The studio's canvas is opaque (`alpha: false`) with `preserveDrawingBuffer: true`. Everything visible must be drawn on it.
- The fluid simulation and every other module stay unchanged.

**Scale/Scope**:
- **Analysis**: 7 new modules under `audio/analysis/` (`config`, `framer`, `fftCpu`, `fftGpu`, `fftShaders`, `analyser`, `testSignal`).
  - `audioSession.js` is reworked.
  - `audioController.js` and `levels.js` are new, taken from `audioFluid/`; `demo.js` moves to `audio/`.
  - `fftClient.js` is removed; `messages.js`, `syncClock.js` and `featureStore.js` get small changes.
- **GPU toolkit**: 4 small additions across `_shared/gpu/context.js`, `program.js`, `draw.js` and `index.js`.
- **Dunes**: one module folder (`audioDunes/`: 8 JavaScript files and 12 GLSL files), one catalog entry, one thumbnail, one new palette ("Dusk").
- **Tests**:
  - about 14 new or changed jsdom files;
  - 2 new GPU files, plus 2 changed (fluid, toolkit);
  - 1 server native test;
  - 1 binary fixture of about 176 KB.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is still the unfilled template: every principle is a placeholder. As in features 003–005 and the 2026-12-03 plan, the project's working conventions serve as the gate:

| Convention | Status |
|---|---|
| Tests accompany every change, including the module contract tests | ✓ Every new rule has an automated check (research R30). Parity with `fft.c` is checked against the program's real output (R24). |
| The studio works without the server | ✓ **Now fully.** The 2026-12-03 exception (the fluid needed the server) is gone (FR-030, SC-016). |
| The Playground's behaviour and tests are unchanged | ✓ Not touched |
| Every dependency added is justified | ✓ No new package, in the client or the server |
| Modules: no `Math.random`, no clock in a step, pure kernels | ✓ `framer`, `fftCpu`, `analyser` (clock injected), `levels` and the dunes' `mapping`, `camera`, `motes`, `config` and `reference` are pure or have injected inputs. GPU randomness is a PCG hash of index, step and seed. Steps are a fixed 1/60 s. |
| Existing pictures, links and saved items unchanged | ✓ The fluid's picture and mapping are unchanged. The dataset export gains one optional field. Share links and saved items carry knob values only. |
| A GPU-only module explains itself when the GPU is missing | ✓ The dunes show a WebGL 2 message over a still sky (FR-044). The analysis falls back to the CPU and never fails for lack of a GPU (FR-032). |

**Result**: PASS before research, with no exceptions. This revision removes the one exception of the 2026-12-03 plan.

**Re-check after design**: PASS. The design adds no dependency, changes no stored format (one additive export field), leaves every other module's behaviour unchanged, and keeps all the analysis rules testable without a GPU (R30). The added complexity is listed under Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/006-sync-audio-visual/
├── spec.md                       # revised 2026-12-12: Clarifications, Stories 7–8, FR-031–FR-045, SC-012–SC-016
├── plan.md                       # this file (revision of 2026-12-12)
├── research.md                   # R1–R18 (2026-12-03) and R19–R30 (2026-12-12)
├── data-model.md                 # + §2.6–2.9 (browser analysis), §4 (dunes); §2.2, 2.3, 2.5, 3.5 revised
├── quickstart.md                 # revised: no server needed by the studio, the two engines, the dunes
├── measurements.md               # + the revision's measurements (pending)
├── contracts/
│   ├── audio-analysis.md         # NEW: framer, CPU engine, GLSL engine, dispatcher, parity fixture
│   ├── gpu-toolkit-webgl2.md     # NEW: GLSL ES 3.00 programs, transform feedback, async read-back, "under", webgl2
│   ├── audio-dunes-module.md     # NEW: catalog entry, module, passes, uniform blocks, drive, tests
│   ├── audio-client.md           # revised: no WebSocket; session, controller, failure codes
│   ├── audio-fluid-module.md     # revised: summary text, panels, session with the GL context, GPU test
│   ├── feature-dataset.md        # revised: `engine`; drops are local only
│   ├── fft-websocket.md          # unchanged; noted: no longer used by the studio
│   └── fft-program.md            # + the parity fixture check
├── checklists/requirements.md    # + note on the revision
└── tasks.md                      # Phase 2 output (/speckit-tasks; NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
web-client/
├── public/thumbs/audio-dunes.webp                 # NEW (made on /studio/__thumbnails from the demo drive)
└── src/
    ├── studio/
    │   ├── catalog.js                             # + "audio-dunes" (2nd in Sync Audio Visual); fluid summary without "server/FFTW"
    │   ├── core/palettes.js                       # + "dusk" (the blueprint's colours), offered first by the dunes
    │   ├── audio/
    │   │   ├── analysis/                          # NEW (contracts/audio-analysis.md)
    │   │   │   ├── config.js                      #   ANALYSIS: 44100 Hz, fftSize 1024, hopSize 512, bins 513, window "hann-symmetric"
    │   │   │   ├── framer.js                      #   44.1 kHz stream → fft.c's windows (half-zero start)
    │   │   │   ├── fftCpu.js                      #   radix-2 FFT in Float64 → raw magnitudes (fft.c scale)
    │   │   │   ├── fftGpu.js                      #   GLSL Stockham FFT: batched rows, async read-back, self-test, loss
    │   │   │   ├── fftShaders.js                  #   GLSL ES 3.00: first stage (window folded in), stage, magnitude
    │   │   │   ├── analyser.js                    #   engine choice, ordered output, CPU takeover, context loss, stats
    │   │   │   └── testSignal.js                  #   integer-only parity signal (also used by the server's fixture test)
    │   │   ├── audioSession.js                    # CHANGED: framer + analyser replace fftClient; no "connecting" state
    │   │   ├── audioController.js                 # NEW: actions, session lifecycle, messages, the two panels (from audioFluid/instance.js)
    │   │   ├── levels.js                          # NEW: voice/noise gate, auto-sensitivity, attack/release, hold (from audioFluid/mapping.js)
    │   │   ├── demo.js                            # MOVED from audioFluid/demo.js (both catalog pictures)
    │   │   ├── messages.js                        # CHANGED: server codes removed
    │   │   ├── syncClock.js                       # CHANGED (small): local drops only; file delay starts at 0.12 s
    │   │   ├── featureStore.js                    # CHANGED (small): meta.engine; export `engine`
    │   │   ├── fftClient.js                       # REMOVED (the studio no longer connects to /fft)
    │   │   └── capture.worklet.js, resampler.js, features.js     # unchanged
    │   └── visualizations/
    │       ├── _shared/gpu/                       # CHANGED (contracts/gpu-toolkit-webgl2.md)
    │       │   ├── context.js                     #   caps.webgl2
    │       │   ├── program.js                     #   { glsl: 300 }, { transformFeedback }, DEFAULT_VERTEX_300
    │       │   ├── draw.js                        #   blend: "under"
    │       │   └── index.js                       #   readbackAsync()
    │       ├── audioFluid/                        # CHANGED: instance.js on audioController; mapping.js on levels.js;
    │       │                                      #          index.js passes its GL context; howItWorks without the server
    │       └── audioDunes/                        # NEW (contracts/audio-dunes-module.md)
    │           ├── index.js                       #   declaration, create(): openGpu({ need: ["webgl2"] }) or the unsupported instance
    │           ├── instance.js                    #   controller + mapping + renderer
    │           ├── mapping.js                     #   feature frames → DunesDrive (pure)
    │           ├── config.js                      #   waves, light, steps, cell, depth range, blur, particleCounts() → glslConstants()
    │           ├── camera.js                      #   flight, phase reduction in double precision, Frame block packing (pure)
    │           ├── motes.js                       #   ~200 motes on the CPU (ctx.rng)
    │           ├── reference.js                   #   CPU reference of passes 1–3 (tests and debug)
    │           ├── renderer.js                    #   programs, resources, the passes, debug readers
    │           └── shaders/                       #   the blueprint's 10 files + present.frag.glsl + spectrum.frag.glsl
    └── __tests__/
        ├── fixtures/fftc-parity.f32 (+ .json)     # NEW: fft.c's output for testSignal (86 × 513 float32) and its SHA-256
        ├── studio/audio/{framer,fftCpu,analyser,audioController,levels}.test.js        # NEW
        ├── studio/audio/{audioSession,messages,featureStore,syncClock}.test.js         # CHANGED
        ├── studio/audio/fftClient.test.js         # REMOVED
        ├── studio/audioDunes/{mapping,camera,config,motes,reference,instance}.test.js  # NEW
        ├── studio/audioFluid/{instance,demo}.test.js                                   # CHANGED (panel title; demo's new path)
        ├── studio/{studio.test.jsx,openGraph.test.js}                                  # 25 → 26 cards; section order
        ├── studio/sweep.contract.test.js          # audio-dunes exempt, like audio-fluid
        └── gpu/
            ├── audioAnalysis.gpu.test.js          # NEW
            ├── audioDunes.gpu.test.js             # NEW
            ├── audioFluid.gpu.test.js             # CHANGED (session stub)
            └── toolkit.gpu.test.js, probe.gpu.test.js   # + the toolkit additions; records webgl2 / floatTarget / TF
server/
└── test/
    ├── native/fftFixture.test.js                  # NEW: fft.c(testSignal) is byte-identical to the committed fixture
    └── manual/makeFftFixture.js                   # NEW: regenerates the fixture with the real fft binary
README.md                                          # Sync Audio Visual analyses in the browser; /fft kept for other clients; 26 visualizations
docs/adding-a-visualization.md                     # + "WebGL 2 modules" (glsl: 300, need webgl2, state hygiene, ?raw shaders)
```

**Structure Decision**:
- The browser analysis lives under `audio/analysis/`, framework-free and testable in jsdom. The only GPU-bound file is `fftGpu.js`, and it receives the visualization's toolkit handle instead of creating a context.
- The session keeps its public API (`start`, `pause`, `play`, `stop`, `takeDue`, `store`, `latencyMs`, `framesPerSecond`). The visualizations therefore change only in how the session is created, with the GL context, and in the readout.
- The dunes are an ordinary studio module in the existing section. They are organised as the blueprint is (`config.js` as the single source of truth, `?raw` GLSL files assembled with generated constants), adapted to the studio's module rules.
- The server is not touched beyond one test and one manual script.

## Delivery Order

The order for `/speckit-tasks`. Each step ends with `npm test` passing in both packages (and `npm run test:gpu` for the GPU steps), and each can ship on its own.

| Step | Content | Stories | Notes |
|---|---|---|---|
| 0–7 | The 2026-12-03 plan: `fft.c` and its deploy action, `/fft`, the server deploy, the client pipeline, the fluid, the microphone, failures, data, the thumbnail | 1–6 | **Built.** Pending measurements are listed in measurements.md. |
| 8 | Analysis core: `analysis/config`, `framer`, `fftCpu`, `testSignal`. The fixture from `server/test/manual/makeFftFixture.js` (needs FFTW locally, or a CI run). `native/fftFixture.test.js`. jsdom tests: framing, CPU engine against the fixture, feature parity. | 7 | Pure code. Proves parity before anything uses it. |
| 9 | `analyser.js` with the CPU engine only. `audioSession.js` without the WebSocket. `syncClock`, `featureStore` and `messages` changes. Remove `fftClient.js` and its test. The "Analysis" panel. | 7 | **The revision's MVP**: the studio works with the server stopped (SC-016) |
| 10 | Toolkit WebGL 2 additions, with their GPU tests and the probe record | 7, 8 | Independent of Steps 8–9 |
| 11 | `fftGpu.js` and `fftShaders.js`, the self-test, engine selection, `?fft=cpu`, CPU takeover and loss handling in `analyser.js`. The fluid passes its GL context. `audioAnalysis.gpu.test.js`. | 7 | Needs Steps 9 and 10 |
| 12 | `audioController.js` (from `audioFluid/instance.js`), `levels.js` (from `audioFluid/mapping.js`), `demo.js` moved | 7, 8 | Pure refactor: the fluid's tests pass before and after |
| 13 | Dunes renderer: `config` and `glslConstants`, `camera`, `motes`, `reference`, the 12 shaders, `renderer.js`, driven by the demo frames. jsdom and GPU tests. | 8 | Needs Step 10. Tune the starting values by eye against the blueprint's Figures 3–4. |
| 14 | Dunes module: `mapping`, `instance` (controller), `index`, the catalog entry, the "Dusk" palette, the unsupported path, the thumbnail, card counts, the sweep exemption. README and adding-a-visualization. | 8 | Needs Steps 11–13 |
| 15 | Quickstart pass and measurements: SC-004 and SC-012–SC-016 on the reference laptop and phone; the browser matrix | 7, 8 | Records numbers in measurements.md |

Steps 8–9 and Step 10 can proceed in parallel. Step 13 can start as soon as Step 10 lands. Step 12 can be done any time after Step 9.

## Complexity Tracking

No constitution principles exist to violate. These additions carry cost, and are listed so that they are chosen deliberately.

**Added by this revision**:

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| Two analysis engines (GLSL and CPU) behind an ordered dispatcher | The user's choice (Clarifications 2026-12-12): an FFT in GLSL with a CPU fallback | *CPU only*: the user chose the GLSL FFT. *GLSL only*: WebGL 1 devices, devices without float targets, lost contexts and hidden tabs would lose analysis. |
| Asynchronous read-back (PBO and fence) of every spectrum | The voice detector, onsets, sync clock and dataset are stateful CPU code, tested in jsdom, and need every spectrum | A synchronous `readPixels` stalls behind the previous frame's work. Moving the detector to GLSL would duplicate tuned, tested logic (R21). |
| A committed binary fixture of `fft.c`'s output (about 176 KB) and a server test that guards it | Proves that the browser reproduces the program the server runs, framing and scaling included | A direct-DFT reference proves agreement only with a reimplementation of `fft.c` (R24) |
| Toolkit additions: GLSL ES 3.00, transform feedback, async read-back, "under" blend, `webgl2` | `texelFetch` and PBOs for the FFT; transform feedback, `gl_VertexID` and uniform blocks for the dunes | Raw WebGL 2 inside each module would duplicate the toolkit's context-loss handling and program cache (R25) |
| The dunes' extra full-screen pass and offscreen `LAYER` | In the blueprint, the sky and the vignette are CSS layers around a transparent canvas. The studio's canvas is opaque, and recordings and thumbnails capture only the canvas. | Drawing terrain first and particles additively over it changes the look under bright glows (R26) |
| `audioController.js` and `levels.js`, shared by the two visualizations | Both visualizations have the same actions, session lifecycle, messages, readouts and level following | Copying about 200 lines into the dunes means two copies to keep in step (R29) |
| The server's `/fft`, `fft.c` and Deploy FFT, kept although the studio does not use them | The user's choice | Removal would be a separate change. Until then, CI keeps building and testing them. |

**Still valid from 2026-12-03**: `@fastify/websocket`, the user's C program with its system packages and deploy action, and the protocol additions to the server task (they serve the kept `/fft`); the shell hooks `setPlaying` and `ctx.requestPlay`; `fluid/gpu.js` with `{ opening }` and `inject()`.

**Retired**:
- "One visualization that needs the server": no longer true (FR-030, SC-016).
- Sizing the file-mode `DelayNode` for network round trips: it still adjusts itself, but now starts at 0.12 s.
