# Data Model: Sync Audio Visual

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md) · **Decisions**: [research.md](./research.md)

Nothing is persisted on the server. On the client, only the visualization's knob values persist, through the existing share-link, saved-item and export formats, with no format change. Everything else lives for one connection or one session.

---

## 1. Server

### 1.1 `AudioConfig` (server/src/audio/config.js)

Read once from the environment at start-up. Invalid values stop the server with a clear message.

| Field | Env | Default | Validation | Derived |
|---|---|---|---|---|
| `fftBin` | `FFT_BIN` | development: `<repo>/fft` (built from `fft.c` at the root); production `.env`: `/var/www/brain-harness/fft/fft` | non-empty string. A missing file logs a warning at start-up but does not stop the server. | — |
| `ffmpegBin` | `FFMPEG_BIN` | `ffmpeg` | non-empty string | — |
| `sampleRate` | `SAMPLE_RATE` | 44100 | integer 8,000–192,000 | — |
| `fftSize` | — | 1024 | constant; must equal `N` in `fft.c` (native test) | `bins = fftSize/2 + 1` = 513 |
| `hopSize` | — | 512 | constant; must equal `HOP` in `fft.c` (native test) | — |
| `maxConnections` | `MAX_CONNECTIONS` | 16 | integer ≥ 1 | — |
| `idleTimeoutMs` | `IDLE_TIMEOUT_MS` | 60,000 | integer ≥ 1,000 | — |
| `maxPayload` | — | 65,536 | constant | — |
| `maxBufferedBytes` | — | 262,144 | constant | — |
| `allowedOrigins` | `CORS_ORIGIN` (existing) | `[]` | existing parsing | — |
| — | — | — | — | `frameBytes = bins × 4` = 2052 |

### 1.2 Control messages (server → client, WebSocket text)

| `type` | Fields | When |
|---|---|---|
| `config` | `sampleRate`, `fftSize`, `hopSize`, `bins`, `frameBytes`, `format` (`"pcm"` or `"encoded"`), `window: "hann"`, `magnitude: "linear"` | Once, first message, before any spectrum |
| `drop` | `where: "input"`, `bytes` | Each incoming binary chunk dropped because the sink needs draining |
| `drop` | `where: "output"`, `frames` | Just before the next spectrum sent after `frames` were skipped for backlog |

Full schema: [contracts/fft-websocket.md](./contracts/fft-websocket.md). The client sends no text messages. Any it does send are ignored (reserved).

### 1.3 Spectrum frame (server → client, WebSocket binary)

`frameBytes` bytes = `bins` × float32 little-endian. Element `k` is the normalized linear magnitude of frequency `k × sampleRate / fftSize` Hz. The frame carries no index. Its position in the stream (R5) identifies it.

### 1.4 `ListenerSession` (one per open connection; server/src/audio/fftSession.js)

| Field | Meaning |
|---|---|
| `format` | `"pcm"` or `"encoded"` |
| `fft` | the analysis child process |
| `ffmpeg` | the decoder child process, or `null` in `pcm` mode |
| `sink` | where client bytes go: `ffmpeg.stdin`, or `fft.stdin` |
| `pending` | `Buffer` of output not yet a whole frame (reframer) |
| `droppedInputBytes` | total input dropped (for logs and tests) |
| `skippedFrames` | output skipped since the last notice |
| `lastAudioAt` | time of the last binary message (idle limit) |
| `cleaned` | becomes true once; guards the idempotent cleanup |

**States**:

```text
            admit ok            first close / error / child exit / idle
 (upgrade) ─────────▶ OPEN ──────────────────────────────────────────▶ CLEANED
     │                 │ binary msg: write to sink, or drop + notice           ▲
     │ refused         │ stdout data: reframe → send, or skip + count          │
     ▼                 ▼                                                       │
  CLOSED (1008/1013, no process started)            SIGKILL after 1 s if alive ┘
```

Rules: `active` goes up only on entering OPEN, and down exactly once on entering CLEANED. In CLEANED no further `send`, `write` or `spawn` happens.

---

## 2. Client: audio pipeline (web-client/src/studio/audio/)

### 2.1 `CaptureBatch` (worklet → main thread, `port.postMessage`)

| Field | Type | Meaning |
|---|---|---|
| `samples` | `Float32Array` (transferred) | mono samples at the context's rate; 512 per batch |
| `startFrame` | integer | the worklet's `currentFrame` at `samples[0]` |

### 2.2 `StreamClock` (syncClock.js)

| Field | Meaning |
|---|---|
| `serverRate`, `fftSize`, `hopSize` | from the `config` message |
| `t0` | context time of the first captured sample (`startFrame / ctx.sampleRate` of the first batch) |
| `samplesSent` | server-rate samples sent since the start of the source |
| `droppedSamples` | sum of `drop/input` `bytes / 4` |
| `framesReceived` | spectra received, plus every `drop/output` `frames` |
| `delay` | `D`, the file-mode sync delay in seconds (starts 0.25, rises only, maximum 1.0) |
| `lateWindow` | arrival lateness of the frames in the last second (for raising `D`) |

Derived for frame `f` (the program starts with half a window of zeros, so the centre of frame `f`'s window is sample `f·hop`): centre `c_f = f·hop + droppedSamplesBefore(f)`; `timestamp = c_f / serverRate`; context time of its centre `t0 + c_f / serverRate`; its window's last sample is `c_f + hop`. File mode: due at that context time plus `D`. Microphone mode: due on arrival. Formulas: [research R11](./research.md#r11-keeping-sound-and-picture-in-sync).

### 2.3 `AudioSession` (audioSession.js)

| Field | Meaning |
|---|---|
| `kind` | `"file"` or `"mic"` |
| `label` | the file name, or "Microphone" |
| `state` | see below |
| `error` | `{ code, message }` when `state` is `failed` |
| `clock` | `StreamClock` |
| `store` | `FeatureStore` |
| `pendingFrames` | feature frames received but not yet due |
| `latencyMs` | mic: measured; file: `D × 1000` |

**States and transitions**:

```text
idle ──start(file|mic)──▶ preparing ──graph+permission ok──▶ connecting ──config msg──▶ playing
  ▲                          │ denied / undecodable / no worklet      │ refused / unreachable    │ ▲
  │                          ▼                                         ▼                          │ │
  │                        failed ◀──────────────────────────────── failed                       │ │
  │                          │ retry (same source)                                      pause()   │ │ play()
  │                          └──────────────▶ preparing                                           ▼ │
  │                                                                                           paused
  │      stop() / ended (file) / destroy() from any state                                       │
  └────────────────────────────────────────────────────────────────── stopped ◀─────────────────┘
                                                    connection lost while playing → paused + failed("lost")
```

- In `paused`: a file's `<audio>` is paused. For the microphone, `ctx.suspend()` stops batches. The socket stays open, and if the server's idle limit closes it, `play()` reconnects first (no message). After a reconnect, the stream clock starts again from the current position in the file (`t0` and `samplesSent` reset; the file's current time becomes the timestamp offset).
- `stopped` releases everything: the `<audio>` element and its object URL, the microphone tracks (the browser's indicator turns off), the worklet node, the `AudioContext` and the socket. `stopped` is final for that session. A new start makes a new session.
- `failed` codes (each has its own message; see [contracts/audio-client.md](./contracts/audio-client.md)): `unreachable`, `busy`, `lost`, `refused`, `mic-denied`, `mic-insecure`, `mic-missing`, `undecodable`, `too-short`, `unsupported`.

### 2.4 `FeatureFrame` (features.js output; one dataset row)

| Field | Type | Range | Meaning |
|---|---|---|---|
| `timestamp` | number | ≥ 0 s | centre of the frame's window, from the start of the source (corrected for drops). The first frame is 0. |
| `voice` | number | 0–1 | 80 Hz–4 kHz energy, fixed scale |
| `voiceActive` | boolean | — | voice detected (debounced: on after 4 voice-like frames, off 15 frames after the last) |
| `voiceOnset` | boolean | — | a syllable starting while there is voice (not stored in the download) |
| `spectrum` | number[32] | 0–1 | log-spaced bands, 20 Hz to min(20 kHz, Nyquist), fixed scale |
| `bass` | number | 0–1 | 20–250 Hz energy, fixed scale |
| `mid` | number | 0–1 | 250–4,000 Hz energy, fixed scale |
| `treble` | number | 0–1 | 4,000–16,000 Hz energy, fixed scale |
| `power` | number | 0–1 | all bins ≥ 20 Hz, fixed scale |
| `centroid` | number | 0 to Nyquist, in Hz | spectral centroid; 0 below −70 dBFS |
| `onset` | boolean | — | bass onset in this frame |

Fixed scale: `clamp((dB + 60) / 60, 0, 1)`, where 0 dBFS is a full-scale sine. Definitions: [research R12](./research.md#r12-feature-extraction-definitions-and-normalization), [contracts/feature-dataset.md](./contracts/feature-dataset.md).

In memory, frames are stored column-wise in typed arrays (a `Float32Array` for each scalar field, and one 32-wide `Float32Array` block for the spectrum). They are only turned into objects for export.

### 2.5 `FeatureStore` (featureStore.js): the stored feature dataset

| Field | Meaning |
|---|---|
| `meta` | `sampleRate`, `fftSize`, `hopSize`, `source: { kind, label }`, `startedAt` (ISO time) |
| capacity | 103,360 frames = 20 minutes at 86.13 frames/s; a ring buffer |
| `droppedFromStart` | frames dropped from the start once the store was full |
| memory | 39 floats (32 spectrum bands + 7 scalars) × 4 B × 103,360 ≈ 16.1 MB (< 20 MB, SC-010) |

Operations: `append(frame)`, `latestAtOrBefore(t)` (binary search by timestamp), `size()`, `toJSON()` (the export in [contracts/feature-dataset.md](./contracts/feature-dataset.md)), `clear()`. A new source starts a new store.

---

## 3. Client: the visualization (web-client/src/studio/visualizations/audioFluid/)

### 3.1 Knobs

**Revised after testing:** the visualization offers only the palette. The table below is the original design; the mapping now uses its defaults (bass push, mid swirl and treble sparkle 1, Sensitivity Auto, Smoothing 0.5, Color from brightness, noise gate −45 dBFS) and the fluid gets fixed values (`FLUID_VALUES` in `instance.js`: Curl 25, Velocity dissipation 0.6, Density dissipation 1.2, Splat radius 0.25). Shown: `palette` (default `magma`), offering ten vivid five-colour palettes first (Electric Neon, Tropical Paradise, Sunset Explosion, Cyberpunk, Candy Pop, Mediterranean, Acid & Lime, Vibrant Luxury, Fresh & Organic, Digital Future; `VIVID_PALETTE_OPTIONS` in `core/palettes.js`, used across their whole range) and then the studio's usual six. Hidden: `demo` (toggle, off; only the catalog picture's recipe turns it on). No Quality, no seed (`random: false`).

Original table (all `live`; fluid knobs keep the fluid simulation's keys, ranges and meanings):

| Key | Label | Type | Range / choices | Default |
|---|---|---|---|---|
| `bassPush` | Bass push | range | 0–2, step 0.05 | 1 |
| `midSwirl` | Mid swirl | range | 0–2, step 0.05 | 1 |
| `trebleSparkle` | Treble sparkle | range | 0–2, step 0.05 | 1 |
| `sensitivity` | Sensitivity | choice | `auto`, `low`, `medium`, `high` | `auto` |
| `smoothing` | Smoothing | range | 0–0.95, step 0.05 | 0.5 |
| `noiseGate` | Noise gate (dB) | range | −70 to −20 dBFS, step 1 | −45 |
| `colorFrom` | Color from | choice | `brightness`, `cycle` | `brightness` |
| `curl` | Curl | range | 0–50, step 1 | 25 |
| `velocityDissipation` | Velocity dissipation | range | 0–4, step 0.01 | 0.6 |
| `densityDissipation` | Density dissipation | range | 0.1–4, step 0.01 | 1.2 |
| `splatRadius` | Splat radius | range | 0.05–1, step 0.01 | 0.25 |
| `palette` | Palette | palette | studio palettes | `magma` |
| `demo` | (hidden) | toggle | — | off; only the catalog picture's recipe turns it on |
| `quality` | Quality | added by `withQuality` | Auto, Low, Medium, High | Auto |
| `pressureIterations`, `pressure`, `splatForce` | — | not shown | fixed at the fluid's defaults (20, 0.8, 6000) | — |

Fixed Sensitivity levels set the gain against the fixed scale: Low ×0.6, Medium ×1, High ×1.8. Auto uses the running-peak normalization ([research R13](./research.md#r13-mapping-the-sound-to-the-fluid)).

### 3.2 Presets

**Revised after testing:** none (no Animated sweep either). The original presets were:

| id | Name | Values |
|---|---|---|
| `club` | Club | bassPush 1.6, midSwirl 0.8, trebleSparkle 0.6, smoothing 0.3, curl 30, velocityDissipation 0.8 |
| `ambient` | Ambient | bassPush 0.5, midSwirl 1.4, trebleSparkle 0.4, smoothing 0.8, densityDissipation 0.4, velocityDissipation 0.2 |
| `voice` | Voice | bassPush 0.4, midSwirl 1.6, trebleSparkle 1.0, sensitivity `high`, smoothing 0.6 |
| `sparkle` | Sparkle | bassPush 0.8, midSwirl 0.6, trebleSparkle 2.0, smoothing 0.2, curl 45 |

Plus the studio's automatic "Animated sweep" (sweep targets: `curl` wave 10–45, `densityDissipation` wave 0.4–2.0).

### 3.3 Actions

| id | Label | Key | Effect |
|---|---|---|---|
| `mic` | Microphone | `m` | start a microphone session (stops any other) |
| `stop` | Stop | `s` | stop the active session; the demonstration pulse returns |
| `download` | Download data | `d` | export the `FeatureStore` as JSON, or note "No data yet" |

The studio allows at most four action buttons per module (`modules.contract.test.js`), so the fluid simulation's Clear is not offered here: with an audio source the ink fades on its own (Density dissipation).

### 3.4 `MappingState` (mapping.js; per instance, reset on Reset and on a new source)

| Field | Meaning |
|---|---|
| `env` | smoothed `{ bass, mid, treble, power, centroid }` after Sensitivity and Smoothing |
| `peaks` | running peaks for Auto sensitivity (10 s release) |
| `orbit` | the mid swirl's current angle |
| `stepCount` | steps since reset (for the sustained-bass cadence) |
| `lastFrame` | the last feature frame applied (held between frames) |

Output per step: `Splat[]` (at most 12) in the fluid's existing splat shape `{ x, y, dx, dy, color: [r,g,b], gain?, radiusScale? }` with `x` and `y` in 0–1 (y up).

### 3.5 Readout (`ctx.reportStats`)

`{ source, bass, mid, treble, framesPerSecond }`. Below the status line, a separate **WebSocket /fft (PCM)** panel (`ctx.reportDetails`, always shown) has `{ connection, latencyMs, requestsSent, responsesReceived, waiting, waitingMs, dropped }`: `connection` is not connected, connecting, open, open (paused), failed or closed (the last counts stay after Stop); `waitingMs` = `waiting` × 11.6 ms. `requestsSent` counts audio chunks sent to `/fft` (512 samples, 11.6 ms each), `responsesReceived` the spectra back (one per chunk), `waiting` = sent − received − dropped by the server (so `waiting` × 11.6 ms ≈ the round trip), and `dropped` the chunks dropped in the browser (socket backed up) or reported dropped or skipped by the server. Values are rounded to 2 decimals, and reports are throttled to 4 per second.

---

## 4. Relationships

```text
AudioConfig ──announces──▶ config message ──initialises──▶ StreamClock
ListenerSession 1 ── 1 WebSocket ── 1 AudioSession (client)
AudioSession 1 ── 1 FeatureStore ──*── FeatureFrame
spectrum frame ──features.js──▶ FeatureFrame ──(due per StreamClock)──▶ MappingState ──▶ Splat[] ──▶ fluid.inject()
Knob values ──▶ mapping params + fluid uniforms (no audio data in config, share links or saved items)
```
