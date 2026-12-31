# Contract: the browser audio pipeline

> **Since 2026-12-31** sounds and music count, not only a voice: [sound-detection.md](../../009-sound-kaleidoscope-downloads/contracts/sound-detection.md). In the code `setVoiceGate`, `voiceGate`, `voiceActive`, `voiceOnset` and `voiced` below are now `setSoundGate`, `soundGate`, `soundActive`, `soundOnset` and `sounding`, and `levels.js` uses the levels above the background.

**Implements**: spec FR-015 to FR-020, FR-024 to FR-027, FR-030, FR-036, FR-037 · **Decisions**: research R9–R11, R19, R22, R27, R29 · **Code**: `web-client/src/studio/audio/`

**Revised 2026-12-12.** The studio no longer connects to `/fft`: the browser analyses the sound itself ([audio-analysis.md](./audio-analysis.md)), and `fftClient.js` has been removed. The visualizations share one controller (`audioController.js`) and one set of level helpers (`levels.js`).

These modules are framework-free; React never sees them. The visualization owns one controller, and the controller owns at most one `AudioSession` at a time. Every module except `capture.worklet.js` runs in jsdom tests with stubs for the browser APIs.

```text
<audio> / getUserMedia ─▶ AudioContext graph ─▶ capture.worklet.js ─CaptureBatch─▶ resampler ─▶ framer ─▶ analyser ─▶ spectra
                       └─▶ DelayNode(D) ─▶ GainNode ─▶ speakers (file only)                                                │
                                                                                                                           ▼
visualization.step() ◀── controller.takeFrames() ◀── syncClock.takeDue(now) ◀── pending FeatureFrames ◀── features.js ◀──┘
                     └── controller.pump() ──▶ analyser.pump() (GLSL engine: poll read-backs, dispatch new windows)
```

## `capture.worklet.js` (AudioWorkletProcessor `"sva-capture"`), unchanged

- Input: 1 to 8 channels, mixed down to mono by averaging.
- Every 4 render quanta (512 frames), it posts `{ samples: Float32Array(512), startFrame }` with the buffer transferred. `startFrame` is `currentFrame` at `samples[0]`.
- It has one output that stays silent, which the session connects to the destination through a gain of 0, so every browser keeps processing the node. It has no imports, and `process()` returns `true`.

## `resampler.js`, unchanged

```js
const rs = createResampler({ fromRate, toRate });   // toRate = ANALYSIS.sampleRate (44,100)
const out = rs.push(samples);                       // Float32Array at toRate
rs.reset();
```

Streaming linear interpolation, continuous across batches (research R10). The tests are unchanged.

## Framer and analyser

These are specified in [audio-analysis.md](./audio-analysis.md). The session calls them in this order:
1. Each resampled batch goes to `framer.push(out)`.
2. For each window, the session calls `clock.noteSent(hopSize)` (the clock counts analysis-rate samples handed on, as it counted samples sent before), then `analyser.push(window)`.
3. `analyser.onSpectrum(magnitudes, index, engine)` goes through the same code as the old WebSocket spectra: `clock.nextFrame(…)`, `extract(…)`, the queue and `store.append(…)`.
4. `analyser.onDrop({ frames })` becomes `clock.noteDropped({ frames })`. That happens only through the safety valve, more than 2 s behind.

## `syncClock.js` (small changes)

```js
const clock = createSyncClock({ mode: "file" | "mic", sampleRate, fftSize, hopSize, initialDelay: 0.12 });
clock.anchor(t)                      // context time of the next captured sample
clock.noteSent(n)                    // n analysis-rate samples handed to the framer
clock.noteDropped({ frames })        // windows the analyser dropped (local safety valve)
const meta = clock.nextFrame(arrivalHeardTime, captureClockNow) // → { index, timestamp, centreTime, windowEndTime, dueTime, late }
clock.takeDue(now, queue)            // due frames, in order; the catch-up rule
clock.delay; clock.latencyMs; clock.framesPerSecond; clock.position
```

- The formulas of research R11 still hold. The `samples` drop path (the server's `drop/input`) stays in the code for tests, but the studio no longer produces it.
- File mode: `D` now starts at 0.12 s, because there is no network round trip. It still rises when frames come late.
- Microphone mode: a frame is due when it arrives. The latency is measured from the capture time of the window's last sample to its arrival, so with the GLSL engine it includes the wait for the read-back.
- **Test changes**: the initial delay, and local frame drops shift later timestamps by exactly one hop per dropped frame. The other tests are unchanged.

## `audioSession.js`

```js
const session = createAudioSession({
  kind: "file" | "mic", file?: File, audioContext?: AudioContext,
  analysisGpu?: Gpu,                  // the visualization's toolkit handle; omitted → CPU engine only
  force?: "auto" | "cpu",             // from ?fft=cpu (the controller reads the address)
  onState: (state, info) => {}, onDrop: (info) => {},
  deps: { AudioContext, AudioWorkletNode, getUserMedia, isSecureContext, createAudioElement,
          createObjectURL, revokeObjectURL, workletUrl, now,
          createGpuFft },  // injectable for tests; no WebSocket any more. createGpuFft is fftGpu.js's factory
                           // (null until the GLSL engine exists: then the analyser runs on the CPU, reason "no-gpu")
});
await session.start();   // idle → preparing → playing, or failed
session.pump();          // once per animation frame (the controller calls it): analyser.pump()
session.takeDue(now?);   // FeatureFrame[] due now
session.pause(); session.play(); session.retry(); session.stop();
session.state            // "idle" | "preparing" | "playing" | "paused" | "stopped" | "failed"
session.store            // FeatureStore (meta.engine filled in as frames arrive)
session.analysis         // { engine, reason, analysed, onGpu, onCpu, inFlight, dropped }, from analyser.stats
session.latencyMs; session.framesPerSecond; session.delay; session.framesReceived
```

- **Start order**:
  1. Create the `AudioContext` inside the click, so it is allowed to start.
  2. Load the worklet.
  3. Get the microphone, or load the file into `<audio>` and wait for `canplay` (a 5 s timeout gives `undecodable`).
  4. Create the analysis: the framer, the CPU engine, and the GLSL engine on `analysisGpu` (if given). The analyser runs the self-test now (one synchronous read-back).
  5. Build the graph and start the clock.
  6. `audio.play()` (file only), or `ctx.resume()`.

  The `connecting` state is gone.
- **Pause and Play**: as before. A file's `<audio>` pauses; the microphone's `ctx.suspend()` stops the batches. The framer and the clock continue the same stream on Play, with no reconnect.
- **stop / destroy**: idempotent. It stops the tracks, unloads `<audio>`, revokes the object URL, disconnects the nodes, closes the `AudioContext`, calls `analyser.destroy()` (which releases the GLSL engine's targets, buffers and fences), and clears the queue. The store stays readable for Download data.
- The `requests` getter (the WebSocket counts) is replaced by `analysis`.

### Failure codes and messages

`messages.js` keeps these codes:

| Code | When | Message (shown with `ctx.showMessage`) | Action |
|---|---|---|---|
| `unsupported` | no `AudioWorkletNode` or no `AudioContext` | "This browser can't capture audio from the page, so this visualization can't listen. The other visualizations still work." | — |
| `mic-insecure` | `!window.isSecureContext` | "The microphone only works on the secure (https) address of this site." | — |
| `mic-denied` | `NotAllowedError` | "Microphone access was blocked. Allow it in the browser's site settings." | Try again |
| `mic-missing` | `NotFoundError` / `OverconstrainedError` | "No microphone was found." | Try again |
| `undecodable` | `<audio>` `error`, or no `canplay` in 5 s (file path, not offered by the studio) | "This file couldn't be played. Try an MP3, M4A, OGG, WAV or FLAC file." | — |
| `too-short` | the file ends before one window was analysed (file path) | "This file is too short to analyse." | — |

`unreachable`, `busy`, `refused` and `lost` are removed: there is no server connection. The mention of the audio file disappears from the microphone messages, because the studio no longer offers files. An unknown code reads as `unsupported`.

The analysis itself cannot fail: the CPU engine always works. A GLSL engine that is lost or fails its self-test changes only the Analysis panel's `engine` text. A safety-valve drop shows `ctx.reportNotice("Some audio was skipped to keep up; the picture stays in sync.")` at most once every 10 s.

## `audioController.js` (new; research R29)

```js
const c = createAudioController({
  ctx, deps = browserAudioDeps(), createSession = createAudioSession,
  analysisGpu = null,                   // the visualization's toolkit handle, or null
  readAddress = () => location.search,  // for ?fft=cpu; injectable
});
c.action(id)          // "mic" | "stop" | "download" (other ids are ignored)
c.pump()              // session.pump() when a session is playing; at most once per animation frame (later calls do nothing)
c.takeFrames(values)  // → { frames, demo }: the FeatureFrames due this animation frame (demo: false), or one demo frame
                      //   when values.demo is on and no source is active (demo: true), or { frames: [], demo: false };
                      //   at most once per animation frame (a second call in the same frame gives no frames)
c.endFrame()          // called at the end of the instance's render(): re-arms pump() and takeFrames() for the next frame
c.setPlaying(playing) // the visitor's Play / Pause → session.play() / session.pause()
c.active              // a session is preparing, playing or paused
c.report()            // the two panels (below); called by the instance about twice a second
c.destroy()           // stops the session; no further reports
```

- It holds what `audioFluid/instance.js` did before this revision: starting and stopping sessions, `ctx.requestPlay()` on start, state messages with "Try again", the gesture message, notices at most once every 10 s, keeping the last session's store for Download data, and the "No data yet: use the microphone first." note.
- `pump()` and `takeFrames()` each keep a once-per-animation-frame guard. The instance re-arms both with `endFrame()` at the end of `render()`, as the fluid instance did with `pulled`. The instance calls `pump()` in its first `step()` of a frame, and again in `render()`; the second call does nothing unless the frame had no step.
- **Panels** (`ctx.reportDetails`):
  - **Microphone** (`slot: "controls"`): `{ source, latencyMs, bass, mid, treble, framesPerSecond }`, with the same rules as before. The levels come from the instance (`c.report({ levels })`), because each visualization smooths them its own way.
  - **Analysis** (`slot: "status"`): `{ engine, analysed, onGpu, onCpu, inFlight, dropped }`. `engine` uses the texts in [audio-analysis.md](./audio-analysis.md#analyserjs-engine-choice-order-fallback). Before the first session it shows "not started"; after Stop it keeps the last values.
- **Tests** (`audioController.test.js`):
  - Each action does what it should, against a fake session.
  - Messages and "Try again" appear for each code.
  - `takeFrames` gives frames once per animation frame.
  - The demo appears only with no source.
  - Download with no data shows the note.
  - The panels show the right fields and dashes.
  - `?fft=cpu` is passed on as `force: "cpu"`.
  - `destroy()` stops everything.

> **Since 2026-12-31** (FR-026 of `specs/007-kaleidoscope-random/spec.md`): `c.setVoiceGate(db)` sets the softest voice that counts, for the session that runs and for later ones. It reaches `createFeatureExtractor()` as the option `voiceGate`, a function asked at every frame, through both session factories (`audioSession.js`, and `web-client/src/app/nativeSession.js` in the apps). Without it, it is `VOICE_GATE_DB`, −45 dBFS. Only Kaleidoscope custom sets it.

## `levels.js` (new; taken from `audioFluid/mapping.js`, research R27)

```js
const lv = createLevels();   // per instance
lv.step(frames, values)      // → { gateOpen, voiced, onset, env: { bass, mid, treble, power, colour } }
lv.reset()
```

It contains the voice-only rule (`voiceActive`), the noise gate (default −45 dBFS, opening at the gate and closing 3 dB below it), auto-sensitivity (a running peak with a 30 dB range, at least 15 dB above the bottom before "full", a 10 s fall), the attack (30 ms) and the release (30 ms + smoothing × 600 ms), and the 15-step hold. The rules are exactly those in [audio-fluid-module.md §5](./audio-fluid-module.md#5-mapping-audiofluidmappingjs-pure). `audioFluid/mapping.js` and `audioDunes/mapping.js` both use it. The fluid's mapping tests pass unchanged, and `levels.test.js` covers the helpers directly.

## `demo.js` (moved from `audioFluid/demo.js`)

`demoFrame(stepIndex, seed) → FeatureFrame`, unchanged. Both visualizations' catalog pictures use it, through the hidden `demo` setting. Its tests move with it.
