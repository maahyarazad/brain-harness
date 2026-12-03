# Contract: the browser audio pipeline

**Implements**: spec FR-015 to FR-020, FR-024 to FR-027 · **Decisions**: research R9–R11 · **Code**: `web-client/src/studio/audio/`

These are framework-free modules. React never sees them: the visualization module owns one `AudioSession` at a time. Every module except `capture.worklet.js` runs in jsdom tests with stubs for the browser APIs.

```text
<audio> / getUserMedia ─▶ AudioContext graph ─▶ capture.worklet.js ──CaptureBatch──▶ resampler ─▶ chunker ─▶ fftClient ─▶ /fft
                       └─▶ DelayNode(D) ─▶ GainNode ─▶ speakers (file only)                             │
                                                                                                         ▼
module.step() ◀── syncClock.takeDue(now) ◀── pending FeatureFrames ◀── features.js ◀── spectra + drop notices
```

## `capture.worklet.js` (AudioWorkletProcessor `"sva-capture"`)

- Input: 1 to 8 channels. Mixes down to mono by averaging.
- Every 4 render quanta (512 frames), posts `{ samples: Float32Array(512), startFrame }` with the buffer transferred. `startFrame` is `currentFrame` at `samples[0]`.
- Has one output that stays silent. The session connects it to the destination through a gain of 0, so every browser keeps processing the node. It holds no state beyond the batch being filled, and has no imports. Its `process()` returns `true`.

## `resampler.js`

```js
const rs = createResampler({ fromRate, toRate });
const out = rs.push(samples /* Float32Array */); // Float32Array at toRate; length varies by ±1 around samples.length · toRate/fromRate
rs.reset();
```

- Streaming linear interpolation. The fractional position and the last input sample carry over between `push` calls, so splitting the input anywhere gives the same output (tested to 1e-6).
- `fromRate === toRate` passes the samples through unchanged (the same values, copied).
- Tests: a 1 kHz sine at 48 kHz resampled to 44.1 kHz has its FFT peak at 1 kHz. Output length over 1 s of input is `toRate ± 1`. A split at every possible point matches the unsplit output.

## `chunker` (inside `audioSession.js`)

Collects resampled samples and emits `Float32Array(hopSize)` chunks. A partial chunk waits for more input and is discarded on stop. Each chunk advances `clock.samplesSent` by `hopSize`.

## `fftClient.js`

```js
const client = connectFft({ url, format: "pcm", WebSocketImpl = globalThis.WebSocket });
client.ready                // Promise<AnalysisConfig>: resolves on the `config` message; rejects with FftError
client.onSpectrum = (Float32Array) => {}   // one call per binary message, already length-checked
client.onDrop = ({ where, bytes?, frames? }) => {}
client.onClose = (FftError | null) => {}   // null after close() by us
client.send(Float32Array)  // no-op unless open; returns false if dropped locally (bufferedAmount > 64 KiB)
client.close()
```

- URL: `fftUrl()` gives `wss://` or `ws://` on the page's host, or on the host of `VITE_API_BASE_URL` when that is set. The path is `/fft?format=pcm`.
- `binaryType = "arraybuffer"`. A binary message whose length ≠ `config.frameBytes` closes the client with `FftError("protocol")`.
- **Client-side backpressure**: if `socket.bufferedAmount` exceeds 64 KiB (about 0.37 s of audio), `send` drops the chunk, returns `false`, and the session adds `hopSize` to `droppedSamples`. A slow uplink then cannot build up delay.
- Mapping close events to errors:

| Event | `FftError.code` |
|---|---|
| Connection fails before `config` (no server, 404, proxy without upgrade) | `unreachable` |
| Close 1013 | `busy` |
| Close 1008 `origin not allowed` | `refused` |
| Close 1011, or an unexpected close after `config` | `lost` |
| Close 1000 `idle` | `idle` (handled silently: reconnect on `play()`) |
| No `config` within 5 s of opening | `unreachable` |

## `syncClock.js`

```js
const clock = createSyncClock({ mode: "file" | "mic", sampleRate, fftSize, hopSize });
clock.start(t0)                       // context time of the first captured sample
clock.noteSent(n)                     // n server-rate samples sent
clock.noteDropped({ samples?, frames? })
const meta = clock.nextFrame(arrivalContextTime) // → { index, timestamp, centreTime, dueTime }
clock.takeDue(nowContextTime, queue)  // removes and returns due frames, in order; applies the catch-up rule
clock.delay                           // D (s), file mode
clock.latencyMs                       // mic: median of the last second; file: D × 1000
```

- Formulas as in research R11. Pure: every time is passed in, and the clock never reads one itself.
- File mode: `D` starts at 0.25 s. If more than 5% of the last second's frames arrived after `dueTime`, `D = min(1.0, p95(lateness) + D + 0.05)`. `onDelayChange(D)` fires so the session can ramp the `DelayNode` over 0.3 s. `D` never decreases.
- Catch-up: when `takeDue` finds frames more than 0.5 s overdue, it returns only the newest of them (a tab returning from the background).
- Tests: due times for a 0-latency fake; a frame arriving late is returned at once and counted; `D` rises once under a constant extra 200 ms of latency and then stays; drops shift later timestamps by exactly the dropped amount; the catch-up rule.

## `audioSession.js`

```js
const session = createAudioSession({
  kind: "file" | "mic", file?: File,
  onState: (state, info) => {},       // info: { label, error?, latencyMs?, delay? }; features are pulled with takeDue
  deps: { AudioContext, AudioWorkletNode, getUserMedia, WebSocket, createObjectURL, revokeObjectURL }, // injectable for tests
});
await session.start();   // idle → preparing → connecting → playing, or failed
session.takeDue(now?)    // FeatureFrame[] due now (now defaults to the context's output time)
session.pause(); session.play(); session.stop();
session.store            // FeatureStore
session.state            // "idle" | "preparing" | "connecting" | "playing" | "paused" | "stopped" | "failed"
```

- **Start order**: 1. create the `AudioContext` (inside the click, so it may start); 2. load the worklet; 3. get the microphone, or load the file into `<audio>` and wait for `canplay` (5 s timeout → `undecodable`); 4. connect to `/fft` and wait for `config`; 5. build the graph and start the clock; 6. `audio.play()` (file). The analysis connection must be up before the file plays (FR-027, Story 5 scenario 1).
- **File end** (`ended`): the session stops sending, waits 0.5 s for the last spectra, then moves to `stopped` with `info.reason = "ended"`.
- **Connection lost while playing**: pause the `<audio>`, move to `failed("lost")`, and remember `audio.currentTime`. `retry()` reconnects and resumes from there with a fresh clock, whose timestamps are offset by that time.
- **stop / destroy**: idempotent. It stops the tracks, pauses and unloads `<audio>`, revokes the object URL, disconnects the nodes, closes the `AudioContext` and the socket, and clears the queue.

### Failure codes and messages

| Code | When | Message (shown with `ctx.showMessage`) | Action |
|---|---|---|---|
| `unsupported` | no `AudioWorkletNode` or no `AudioContext` | "This browser can't capture audio from the page, so this visualization can't listen. The other visualizations still work." | — |
| `mic-insecure` | `!window.isSecureContext` | "The microphone only works on the secure (https) address of this site. You can still play an audio file." | — |
| `mic-denied` | `NotAllowedError` | "Microphone access was blocked. Allow it in the browser's site settings, or play an audio file." | Try again |
| `mic-missing` | `NotFoundError` / `OverconstrainedError` | "No microphone was found." | Try again |
| `undecodable` | `<audio>` `error`, or no `canplay` in 5 s | "This file couldn't be played. Try an MP3, M4A, OGG, WAV or FLAC file." | — |
| `too-short` | the file ends before one window (`fftSize` samples) was sent | "This file is too short to analyse." | — |
| `unreachable` | see fftClient | "The audio analysis server isn't available right now." | Try again |
| `busy` | 1013 | "The audio analysis server is busy. Try again in a minute." | Try again |
| `refused` | 1008 | "The audio analysis server refused this page." | — |
| `lost` | see fftClient | "The connection to the audio analysis server was lost." | Try again (resumes the file) |

A `drop` notice shows `ctx.reportNotice("Some audio was skipped to keep up; the picture stays in sync.")` at most once every 10 s.
