# Research: Sync Audio Visual

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

Each entry records a decision, why it was made, and what else was considered. The Technical Context in plan.md had no open `NEEDS CLARIFICATION` items after these.

Numbers used throughout (the user's `fft.c`: sample rate 44,100 Hz, FFT size 1024, hop 512, all fixed):

| Quantity | Value |
|---|---|
| Bins (`N/2 + 1`) | 513 |
| Spectrum message (`bins × 4`) | 2052 B |
| Bin width (`sr / N`) | 43.07 Hz |
| Window length | 23.2 ms |
| Hop (time between frames) | 11.6 ms (86.1 frames/s) |
| Bin of a 1 kHz tone | 23 (23.22) |
| Downstream per listener | ≈ 177 KB/s (1.4 Mbit/s) |
| Upstream per listener (float32 mono) | ≈ 176 KB/s (1.4 Mbit/s) |

---

## R1. Where each stage of the requested pipeline runs

**Decision**:

| Stage (from the request) | Runs in | Why there |
|---|---|---|
| Original audio (PCM, 44.1 or 48 kHz) | Browser: decode the file or capture the microphone, mix down to mono, convert to the server's rate | The server task does no resampling in `pcm` mode |
| Preprocessing: segmentation, Hann window | **C program** (`fft`) | The window has to be applied to each overlapping frame just before its FFT. Only the program that cuts the stream into frames can do that. |
| FFTW3 | **C program** | As requested |
| Magnitude (raw) | **C program** | The server task's output is `BINS` floats per frame, one real value per bin. `fft.c` outputs raw `|X[k]|`, and the browser scales it (R12). |
| Power, bands (bass/mid/treble, 32-band spectrum), spectral centroid, onset | **Browser** (`features.js`, pure) | Costs O(bins) per frame (about 90k multiply-adds per second). Easy to test with known answers in jsdom. Band edges and onset sensitivity are visual tuning, and should not need a server deploy to change. |
| Smoothing, auto-level | **Browser** (mapping layer) | Visual concerns. They are kept out of the stored dataset (R12). |
| Stored feature dataset | **Browser** (`featureStore.js`), downloadable as JSON | Nothing in the server stores data, and the request does not ask for server storage (spec Clarifications) |
| Node (Fastify) | Transport and process management only | As in the server task |

This settles the server task's open question ("Windowing (e.g. Hann), magnitude/dB conversion, and smoothing. Confirm whether these live in the C program or the client"): windowing and raw magnitude are in the C program, as `fft.c` already does. Scaling, dB, smoothing and every feature are in the client.

**Alternatives considered**:
- *Features in the C program*, sent as extra floats after the bins. This breaks the server task's rule that every binary message is exactly `BINS × 4` bytes. It needs C-side tests, and every tuning change becomes a server deploy.
- *Features in Node*, sent as JSON. Every listener's feature work runs on the one small server. JSON of 513 numbers is about 5 KB per frame, against 2 KB binary.
- *Hann window in the browser before sending.* The browser would have to send overlapping, windowed frames (4× the data at hop N/4), not a stream. That is a different protocol from the task's.

## R2. FFT size and hop: fixed at 1024 / 512 by the user's `fft.c`

**Decision** (replaces the earlier "2048 / 512, configurable" decision, after the user supplied the program that runs on the server): the server runs the user's `fft.c` unchanged, with `N = 1024` and `HOP = 512` fixed in the code and no arguments. Node spawns it with no arguments. Node's `FFT_SIZE = 1024`, `HOP_SIZE = 512` and `FRAME_BYTES = 2052` are **constants** in `server/src/audio/config.js`, not environment settings, because a different value would mis-frame every spectrum. A native test fails if they ever differ from the program's measured output. The handshake still announces both, so clients never hard-code them. The exported dataset says `"fftSize": 1024`. The request's data example (`2048`) only showed the shape.

**Rationale**: The program on the server is the source of truth, and the server task says `FFT_SIZE` "must match the C program". Changing the sizes is a change to `fft.c`, which goes through its own action (R8). Compared with 2048, the bass band has 5 bins instead of 11 (enough for an energy level), and the downstream bandwidth is half (1.4 Mbit/s per listener, at most about 23 Mbit/s for 16 listeners).

**Alternatives considered**: Making the sizes arguments (needs a change to `fft.c` and to how it is deployed, for no user-visible gain). Hop 1024 (no overlap) gives 43 frames/s, below the display rate, and loses the energy at frame edges.

## R3. The C program: what `fft.c` does, and why it needs no change

**Decision**: Use `fft.c` exactly as supplied. Its behaviour, verified on 2026-12-03 by compiling it unchanged against a direct-DFT stand-in for FFTW and feeding it generated audio (details in [contracts/fft-program.md](./contracts/fft-program.md)):
- Single precision, `fftwf_plan_dft_r2c_1d(1024, …, FFTW_ESTIMATE)`, planned once per process. **Changed from `FFTW_MEASURE` after production testing:** on the EC2 instance, measuring took 25.4 s for every new connection, during which `fft` read no input and the server dropped every chunk (2,064 drop notices in a 30 s test), then ran at full rate. `FFTW_ESTIMATE` plans at once; at N = 1024 the transform itself takes microseconds either way.
- **Symmetric** Hann window, `0.5·(1 − cos(2πi/(N−1)))`, with `Σw = (N−1)/2 = 511.5`.
- **Raw** magnitudes, `sqrt(re² + im²)`. A full-scale sine at a bin centre reads `(N−1)/4 = 255.75` (measured: 255.75). The browser scales by `4/(N−1)`, and by `2/(N−1)` for DC and Nyquist, so that sine reads 1.0.
- **Half-window zero start**: the frame buffer starts as zeros and takes 512 new samples per frame. The first spectrum comes after 512 samples, and frame `f` covers `[f·512 − 512, f·512 + 512)`. **Its centre is sample `f·512`**, so `timestamp = f·hop/sampleRate` is the window centre, and the first frame is at 0, as in the request.
- I/O: `fread` of 512 floats per frame (blocks until filled or EOF, so it handles short pipe reads), then `fwrite` of 513 floats and `fflush`. At EOF the partial chunk is dropped and it exits 0. Measured: 1 s of a 1 kHz sine gave 86 frames of 2052 bytes, peak bin 23 (raw 247.9), and exit 0.
- It compiles warning-free with `-O2 -Wall -Wextra` in gcc's default GNU mode. It must **not** be built with `-std=c11`, because `M_PI` is then undefined.

**Rationale**: It meets every item of the server task's C checklist. The parts that differ from the earlier plan (symmetric window, raw values, zero start) are fixed constants, so the browser accounts for them exactly at no cost. `FFTW_MEASURE` adds planning time to each new connection. That is the time to the first spectrum, not the steady-state latency. The native latency test measures it, and if it is ever too slow, `FFTW_ESTIMATE` or a wisdom file is a one-line change to `fft.c` through its action.

**Alternatives considered**: Rewriting the program to an argument-driven, normalized version (the earlier plan). It is not needed, and it would change a program the user deploys separately.

## R4. Process management in Node

**Decision**: Follow the server task's reference sketch, split into testable parts:
- `server/src/audio/config.js` reads and validates the environment (R2, R6).
- `server/src/audio/reframer.js` is pure. Chunks go in; whole `frameBytes` frames come out.
- `server/src/audio/fftSession.js` handles one connection: it spawns the children, wires the pipes, drops on backpressure, re-frames output, sends drop notices, and runs one idempotent `cleanup()`. The command to spawn is injected, so tests can use a fake analysis program (a small Node script) without FFTW.
- `server/src/routes/fft.js` is thin. It checks the mode, the origin and the connection limit, and keeps a registry of live sessions so that `app.close()` cleans all of them.

Cleanup sends `SIGTERM` to each child, and `SIGKILL` 1 s later to any that has not exited. The `active` counter goes down exactly once, at the first cleanup. `child.stdin`, `child.stdout` and `ffmpeg.stdin` each get an `error` listener (EPIPE), and the child `error` and `exit` events both run cleanup. A child that exits while the socket is open closes the socket with 1011.

**Rationale**: This keeps every requirement in the server task (one process set per connection, no orphans, no crash on a broken pipe) and makes each one testable on its own. Even if the Node process is killed outright (for example a `systemd` restart), its pipe ends close. `fft` and `ffmpeg` then see EOF on stdin, or EPIPE on stdout, and exit. Orphans cannot survive a parent crash.

**Alternatives considered**:
- *One long-lived `fft` process shared by all connections.* Frames from different listeners would need tagging. That changes the C contract, and one bad stream could stall everyone.
- *FFT in Node* (a JavaScript or WebAssembly FFT). This contradicts the requested FFTW process.

## R5. Keeping timestamps correct when the server drops data: control messages

**Decision**: When the server drops data, it sends a text control message:
- `{"type":"drop","where":"input","bytes":n}` when an incoming chunk is dropped because the sink needs draining (the server task's drop rule). In `pcm` mode, `n / 4` is the number of samples the analysis never saw.
- `{"type":"drop","where":"output","frames":n}` just before the next spectrum actually sent, after `n` spectra were skipped because the socket's backlog was over the limit.

The client adds dropped samples to its stream clock and skipped frames to its frame counter, so the timestamp of every later frame stays right (spec FR-019).

**Rationale**: Spectrum messages carry no index, because the server task fixes them at exactly `BINS × 4` bytes. Without these notices, a single drop would shift every later timestamp, and with it the sync, for the rest of the track. Text messages are already reserved for control, so the binary framing is unchanged. Drops only happen when something is wrong (a stalled child or a slow client), so the extra messages cost nothing in normal use. At a drop, the frame whose window spans the gap is wrong by up to one window. That is acceptable and documented.

**Alternatives considered**:
- *A frame-index header on each spectrum.* This breaks the fixed `FRAME_BYTES` contract.
- *Stamping frames by arrival time in the client.* Network jitter would wobble the sync. Arrival time cannot tell a late frame from a dropped one.
- *Never dropping.* This contradicts "low latency over completeness" and lets memory grow.

## R6. Limits and admission control on `/fft`

**Decision**:

| Limit | Value | Close code |
|---|---|---|
| Unknown `format` | — | 1008 `bad format` |
| Concurrent connections | `MAX_CONNECTIONS`, default 16 | 1013 `too many connections` |
| Browser `Origin` not this site and not in `CORS_ORIGIN` | — | 1008 `origin not allowed` |
| Single message size | 64 KiB (`ws` `maxPayload`) | 1009 (sent by `ws`) |
| `pcm` message not a multiple of 4 bytes | — | 1007 `pcm length` |
| No binary message for `IDLE_TIMEOUT_MS` | default 60,000 | 1000 `idle` |
| Socket backlog before spectra are skipped | 256 KiB | — (drop notice, R5) |
| Analysis or decoder exits or fails while open | — | 1011 `analysis stopped` |

The origin rule: allow a connection with no `Origin` header (command-line clients and tests). Allow one whose `Origin` host equals the request's `Host` (the site itself, whatever name it was reached by). Allow one whose `Origin` is listed in `CORS_ORIGIN`. Refuse the rest.

**Rationale**: `/fft` is public and starts processes, so it needs the cheap guards. The `Origin` check stops other websites from using a visitor's browser to consume the 16 slots. It is not authentication, which stays out of scope as in the server task. The `ws` default `maxPayload` is 100 MiB, far too large. The studio sends 2 KiB messages (one hop), and encoded clients send about 4 KB. The server task suggests a 1 MB backlog, but at 177 KB/s that is nearly 6 s of stale spectra, useless for a live picture. 256 KiB is about 1.5 s. The idle limit frees a slot held by a paused or abandoned tab. The studio reconnects on its own when the visitor presses Play (spec edge cases).

**Alternatives considered**: A per-IP limit (deferred: one shared limit is what the task asks for). Tokens or authentication (out of scope, as in the server task).

## R7. Getting the WebSocket through nginx, Vite and the page router

**Decision**:
- **nginx**: add a `location = /fft` block with `proxy_http_version 1.1`, `proxy_set_header Upgrade $http_upgrade`, `proxy_set_header Connection "upgrade"`, the existing `Host` and `X-Forwarded-*` headers, `proxy_buffering off`, and `proxy_read_timeout` and `proxy_send_timeout` of 120 s. That is longer than the server's 60 s idle limit, so the server decides when to close.
- **Vite dev server**: `"/fft": { target: "ws://127.0.0.1:3000", ws: true }`.
- **Page router** (`server/src/routes/site.js`): add `fft$` to `NOT_PAGES`, so a plain `GET /fft` is never answered with the HTML page.
- **`@fastify/websocket`** (11.x, for Fastify 5) is registered first in `buildApp`, before every other route, as its README requires.
- **Client URL**: `wss://` on https pages and `ws://` on http, on the page's own host. If `VITE_API_BASE_URL` is set, its host is used instead (the same rule as `src/api.js`).

**Rationale**: Without the `Upgrade` and `Connection` headers, nginx turns the upgrade into a plain request and the WebSocket never opens. The current config has neither. The rest keeps the single-origin setup that the site already relies on.

## R8. Building and deploying the program: its own GitHub Action

**Decision** (from the user: "any changes on the compiled version should be made separately by a separated github action"; binary location chosen in clarification):
- `fft.c` lives at the **repository root**. The local build is `cc -O2 -Wall -Wextra -o fft fft.c -lfftw3f -lm`, producing `./fft`, which is git-ignored as `/fft`. `server/package.json` gets the same as `"build:fft"`.
- On the server, the binary is `/var/www/brain-harness/fft/fft`, in its own folder next to `server/` and `web-client/`, so no other deploy's `rsync --delete` can remove it.
- **`.github/workflows/deploy-fft.yml`** is the only thing that builds or replaces it. It runs on `push` to `main` touching `fft.c` or itself, and on `workflow_dispatch`. Its steps:
  1. Build on the runner and run the program's native tests. Nothing is uploaded unless they pass.
  2. Over SSH, install `build-essential` and `libfftw3-dev` if missing, upload `fft.c`, and compile it on the instance (so it matches the instance's CPU, x86 or ARM).
  3. Check the new binary on the instance: 1 s of input must give exactly 176,472 bytes and exit 0.
  4. Atomically replace the live binary, keeping `fft.prev`.

  Full steps: [contracts/fft-program.md](./contracts/fft-program.md#the-deploy-action-githubworkflowsdeploy-fftyml).
- **`deploy-server.yml`** never compiles or touches that folder. It writes `FFT_BIN=/var/www/brain-harness/fft/fft` to `.env` and installs `ffmpeg` if missing. For its own route tests, it builds a throwaway copy of `fft.c` on the runner (`$RUNNER_TEMP/fft`, `REQUIRE_NATIVE=1`), which is never uploaded.
- **`deploy/setup-ec2.sh`** creates the folder, installs `ffmpeg`, and says to run "Deploy FFT" once.
- `FFT_BIN` defaults to `<repo>/fft` in development, resolved from `config.js` the way `publicDir` is. In production it is set in `.env`.

**Rationale**: The binary changes only when its source changes, so it is deployed separately from the Node server. A server deploy then can never break or rebuild the analysis, and an `fft.c` change never restarts the server. Checking on the runner and again on the instance before an atomic rename means a bad build is never live, and open connections are never cut.

**Alternatives considered**:
- *Building inside the server deploy* (the earlier plan): rejected by the user.
- *A committed prebuilt binary*: wrong-architecture risk, and a binary in git.
- *Installing to `/usr/local/bin`*: needs sudo on every update, and is not grouped with the app.
- *Placing it in `server/`*: the server's `rsync --delete` would remove it unless excluded.

## R9. Capturing audio in the browser

**Decision**:
- **Graph**: one `AudioContext` at the device's default rate, with `latencyHint: "interactive"`.
  - *File*: `<audio>` element (object URL of the picked file) → `MediaElementAudioSourceNode`. From there, one branch goes to a capture `AudioWorkletNode`, and the other goes to a `DelayNode` (R11), then a `GainNode`, then the destination.
  - *Microphone*: `getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } })` → `MediaStreamAudioSourceNode` → capture worklet only. The microphone is never played back, which avoids feedback.
- **Capture worklet** (`capture.worklet.js`): mixes the input channels down to mono and collects 4 render quanta (512 frames). Then it posts `{ samples: Float32Array, startFrame }` to the main thread, transferring the buffer. `startFrame` is the worklet's `currentFrame` at the first sample. It has no imports and no other logic.
- **Main thread**: resamples (R10), cuts the stream into one-hop chunks (`hopSize` samples = 2 KiB), and sends each chunk on the WebSocket.
- **Loading the worklet**: `audioWorklet.addModule(new URL("./capture.worklet.js", import.meta.url))`. Vite copies a file referenced this way into the build as an asset. Because the worklet has no imports, it needs no bundling. To verify in `npm run build` / `npm run preview`: if the asset is not emitted, switch to Vite's `?worker&url` import, which bundles it.

**Rationale**: AudioWorklet is available in every browser the studio targets. It keeps capture off the main thread, so a busy page cannot cause audio glitches. Keeping the worklet trivial puts all real logic (resampling, chunking, clocks) in plain modules that jsdom can test. Chunks of one hop give the lowest latency that does not flood the socket (86 messages per second of 2 KiB each). Browser voice processing (echo cancellation, noise suppression, automatic gain) removes music and squashes dynamics, so it is turned off.

**Alternatives considered**:
- *`ScriptProcessorNode`*: deprecated, and runs audio on the main thread.
- *`MediaRecorder` with `?format=encoded`*: its chunking interval, the Opus encoder delay, and ffmpeg's input probing add 0.5–2 s. Sample positions are unknown, so timestamps would be guesses. That is fine for the server's own tests, but not for sync.
- *Web Audio `AnalyserNode`*: an FFT in the browser. Rejected by FR-016, because the request is for the server's FFTW process.
- *Uploading the whole file for analysis ahead of playback*: the server task's drop rules (designed for live use) would drop most of it. A song is about 32 MB of float32, or a large encoded upload.

## R10. Converting to the server's sample rate

**Decision**: Streaming linear interpolation on the main thread (`resampler.js`, pure). It keeps the fractional read position and the last input sample between batches, so the output is continuous across chunk boundaries. When the device rate equals the server rate, samples pass straight through. The resampler also outputs, for each output sample, the context time it corresponds to. `syncClock` uses this (R11).

**Rationale**: One code path that works for every device rate and source. The cost is negligible (about 48k interpolations per second). Linear interpolation aliases a little above about 20 kHz, but the analysis ignores everything above 16 kHz (treble band ceiling) and the result is only drawn. That is the right trade for a visualization.

**Alternatives considered**: `new AudioContext({ sampleRate: 44100 })` lets the browser resample, but whether a microphone stream can be connected to a context at a different rate than the device has varied between browsers. It would need a second path anyway. A windowed-sinc resampler gives better quality that nobody can see, and costs more code.

## R11. Keeping sound and picture in sync

**Definitions** (all times in `AudioContext` seconds):
- `t0`: the context time of the first captured sample: `startFrame / ctx.sampleRate` of the first worklet batch.
- `s`: a sample position in the server-rate stream sent so far. Captured at `t(s) = t0 + s / serverRate`.
- Frame `f`: window centre `c_f = f·hop + droppedSamplesBefore(f)` (R3: `fft.c`'s half-window zero start puts the centre of frame `f` at sample `f·hop`; R5 for drops). The window's last sample is `c_f + hop`.
- Heard position: `now = ctx.getOutputTimestamp().contextTime` where available, else `ctx.currentTime − ctx.outputLatency`.

**Decision**:
- **File mode**: the heard path goes through a `DelayNode` of `D` seconds. Frame `f` is *due* when `now ≥ t(c_f) + D`. Each animation frame, the module takes every due frame from a queue ordered by `f`. A frame that arrives after it was due is applied at once and counted as *late*. `D` starts at 0.25 s. If more than 5% of frames in the last second were late, `D` rises by the 95th-percentile lateness plus 50 ms, ramped over 0.3 s, up to 1.0 s. `D` never falls during a track. The readout shows `D` as "sync delay".
- **Microphone mode**: no delay. A frame is due when it arrives. Latency is measured as arrival time minus `t(c_f + hop)` (when its window's last sample was captured) and shown in the readout.
- **Pause and Play** (FR-024): pause the `<audio>` element (file) or `ctx.suspend()` (microphone, which stops new batches). Resume does the opposite. Stream positions are counted in samples sent, not in wall time, so a pause does not shift anything.
- **Hidden tab**: the studio loop stops, but the file keeps playing and frames keep queuing. When the tab returns, frames that are more than 0.5 s overdue are discarded, apart from the last one, so the fluid catches up to the music instead of replaying the backlog.

**Rationale**: The pipeline's own latency is fixed by the window, the chunking and the network. The only way to show a played file in sync is to delay the sound by that latency. With `t(s)` mapped exactly, the sync error is the rendering jitter (one display frame, about 16 ms) plus how well a hop of 11.6 ms resolves a sound. That is inside SC-003's 50 ms. Expected latency, before network: about 12 ms (half a window) + 11 ms (worklet batch) + 12 ms (main-thread chunk) + 16 ms (render) ≈ 51 ms. Network round trips up to about 150 ms stay within the starting 0.25 s. Slower links raise `D` once, near the start. Changing a `DelayNode` delay while it plays causes a brief pitch bend, which is why `D` only ever rises and is ramped.

**Alternatives considered**:
- *No delay* (picture lags by 60–250 ms): visibly late on beats, against the feature's name.
- *Analyse the whole file first* (rejected in R9).
- *Delaying the picture instead of the sound*: impossible, because the picture can only show what has been analysed.

## R12. Feature extraction: definitions and normalization

**Decision** (implemented in `features.js` as a small stateful extractor; contract in [feature-dataset.md](./contracts/feature-dataset.md)):
- First, scale `fft.c`'s raw magnitudes: `m_k = raw_k · 4/(N−1)`, and `· 2/(N−1)` for DC and Nyquist (R3). A full-scale sine at a bin centre then gives `m = 1`.
- Power per bin `P_k = m_k²`. Level in dB: `L = 10·log10(ΣP + 1e-12)`.
- Fixed scale for every stored value: `level01 = clamp((L + 60) / 60, 0, 1)`. So 0 dBFS (a full-scale sine) is 1, and −60 dBFS or quieter is 0.
- Bands: bass 20–250 Hz, mid 250–4,000 Hz, treble 4,000–16,000 Hz. Each takes the bins whose centre frequencies fall in the band. A band with no bins at the current settings reads 0.
- 32-band spectrum: edges spaced logarithmically from 20 Hz to `min(20 kHz, Nyquist)`. Each band is the power sum of its bins on the same fixed scale. A band narrower than one bin uses the nearest bin.
- Total power: `power` is all bins from 20 Hz upward, on the fixed scale.
- Spectral centroid: `Σ f_k·m_k / Σ m_k` over 20 Hz–Nyquist, in Hz, and 0 when the frame is below −70 dBFS.
- Bass onset: bass flux = positive change of the bass level in dB since the previous frame. An onset is `flux > mean + 1.5·sd` of the flux over the last 0.5 s, and `flux > 3 dB`, and at least 120 ms since the previous onset.
- **Not stored**: auto-level (Sensitivity: Auto) and smoothing are applied in the mapping layer (R13). The stored dataset describes the sound, not the picture.

**Rationale**: A fixed scale makes stored values comparable across time and files. The request's example values (0 to 1) fit it. Summing power per band measures energy, so a wide band is not penalised for its size. The band edges are the common bass/mid/treble split, and the 16 kHz ceiling leaves out the band most affected by lossy compression and resampling. The onset rule is a standard adaptive-threshold spectral flux on the band that carries kicks.

**Alternatives considered**: Mel bands (more code; log-spaced bands look the same for this use). Per-band auto-normalization stored in the dataset (makes the data history-dependent). Storing the full 513-bin spectrum per frame (about 650 MB of JSON per hour of audio; the download would be unusable).

## R13. Mapping the sound to the fluid

**Decision** (pure `mapping.js`; contract in [audio-fluid-module.md](./contracts/audio-fluid-module.md)): each simulation step reads the latest feature frame. Each level first gets Sensitivity applied: Auto divides by a running peak with a 10 s release, floored so silence stays silent. Then Smoothing applies (attack 30 ms, release from Smoothing). The step then makes at most 12 splats through the fluid's existing splat path:
- **Bass**: on an onset, 3 large splats (radius ×1.8) pushed outward from a point in the lower half, with force ∝ bass × Bass push. Between onsets, a sustained bass above 0.5 adds one gentle upward splat every 4 steps.
- **Mid**: one splat per step on a circle around the centre. Its angle advances by `mid × Mid swirl × 0.05` rad per step, and its push is along the tangent, so sustained mid sound keeps a vortex turning.
- **Treble**: `round(treble² × 4 × Treble sparkle)` small splats (radius ×0.35) at seeded random places, with a small random push.
- **Colour**: with "Color from: Brightness", new ink takes the palette position `clamp(log2(centroid / 100) / log2(80), 0, 1)` (100 Hz → start of the palette, 8 kHz → end). With "Palette cycle", it uses the fluid's golden-ratio stroke colours.
- **Amount of ink**: the splat `gain` is `0.4 + 1.6 × power`.
- **Silence** (all smoothed levels below 0.02): no splats.
- Randomness comes from `ctx.rng` only, and there is no clock in the mapping, so the same feature sequence and seed give the same splats (testable).

**Rationale**: Each band gets its own kind of motion, so the picture shows the structure of the sound rather than one undifferentiated pulse. That is the request's bass/mid/treble data made visible. Using the fluid's splat path means the existing stability limits (no white-out or blow-up; spec 005 FR-012) still hold. The cap of 12 splats per step bounds the GPU cost (see the frame-rate goal, SC-007).

## R14. Reusing the fluid simulation

**Decision**: Make one small change to `visualizations/fluid/gpu.js`. `createFluidInstance(canvas, gpu, config, ctx, { opening = true } = {})` can skip the opening splashes, and the instance it returns gains `inject(splats)`, which queues splats through the existing `queue()`/`flush()`. The new module `visualizations/audioFluid/` wraps a fluid instance. It delegates `render`, `resize`, `setQuality`, `update`, `pointer` and `destroy`, and wraps `step()` so it injects the mapping's splats first. The fluid simulation's own behaviour and tests do not change.

**Alternatives considered**:
- *Copy the fluid into the new module*: two solvers to keep in step.
- *Drive the fluid through synthetic pointer events*: pointer splats have a fixed radius and gain, so the mapping could not size bass and treble splats.
- *Add audio to the fluid simulation itself*: the request puts it in a new section, and the fluid visualization should stay as it is.

## R15. What the studio shell needs to add

**Decision**: two optional additions to the module contract (both in [audio-fluid-module.md](./contracts/audio-fluid-module.md)):
1. **`instance.setPlaying?.(playing)`**: the Viewer calls it from its Play and Pause handlers (the visitor's choice). It does **not** call it when the loop pauses because the tab is hidden, so a playing file keeps playing in the background (FR-024).
2. **`ctx.requestPlay()`**: starts the loop when it is paused, and asks for no frames if it is already playing. The module calls it when the visitor starts a source, because starting audio is a deliberate request for motion, even under "reduced motion: start paused".

Everything else uses what already exists: `actions` for the source buttons, `ctx.showMessage` for failures with "Try again", `ctx.reportNotice` for short notes, and `ctx.reportStats` for the readout. The "Audio file…" action creates a hidden `<input type="file" accept="audio/*">` and clicks it inside the button's click handler, so the browser still treats it as a user action. "Download data" uses the same download helper as the studio's exports (`core/exportFile.js`).

**Alternatives considered**: A custom React panel API for modules (a larger contract change for one module). A separate page outside the studio (loses full screen, recording, presets, share links, and the catalog section the request asks for).

## R16. The demonstration pulse with no source (superseded for visitors)

**Update (after testing with a microphone and songs):** visitors asked for the fluid to be still and empty when it is quiet. With no source, nothing is added now, and a noise gate (default −45 dBFS) makes quiet rooms and pauses in music add nothing either. The pulse below remains only for the catalog picture, through a hidden `demo` setting that the `thumbnail` recipe turns on. The original decision follows.

**Decision**: `demo.js` (pure) generates seed-determined feature frames: a bass onset every 0.75 s, a slowly rising and falling mid, faint treble, and a centroid that drifts across the palette. The module feeds them through the mapping at 40% strength while no source is active. A source replaces them, and they come back after Stop. The readout says "source: none — choose Microphone or Audio file".

**Rationale**: The card's sample picture needs something to show, made without audio (the thumbnail page steps the module; [`docs/adding-a-visualization.md`](../../docs/adding-a-visualization.md)). Visitors see at once what the visualization does. Tests and the GPU test can drive the full mapping with no audio. The 40% strength and the readout line make it clear that it is not listening.

## R17. How it is tested

**Decision**:
- **Server (`node --test`)**:
  - Unit tests for `reframer`, `config` and origin rules.
  - Protocol tests through `app.injectWS` (from `@fastify/websocket`) with a fake analysis program (`test/helpers/fakeFft.js`, which echoes fixed-size frames): handshake, frame sizes, close codes, drop notices, idle limit, connection cap, cleanup counts.
  - **Native integration tests** using the real `fft` binary and `ffmpeg`. These are the server task's test plan 1–6. The program's own tests (`test/native/fftProgram.test.js`) also gate the separate deploy action (R8). Each one skips with a clear reason when the binary or ffmpeg is missing, and fails instead when `REQUIRE_NATIVE=1` (set in CI). The tone, the WebM test file and the timing are generated by the tests themselves.
- **Web client (Vitest + jsdom)**:
  - Known-answer tests for `features`, `resampler`, `syncClock`, `featureStore`, `mapping` and `demo`.
  - `fftClient` against a fake `WebSocket`.
  - `audioSession` against fake `AudioContext`, `AudioWorkletNode` and `getUserMedia` stubs.
  - The existing module contract, sweep and thumbnail tests pick up the new module from the catalog.
  - Tests that count catalog cards (24 → 25) and the category order are updated.
- **GPU project (`npm run test:gpu`)**: `audioFluid.gpu.test.js` drives the module with fixture feature frames. A bass onset adds dye where expected, silence lets the dye decay, and the fluid's own GPU tests are unchanged.
- **Manual and optional automated end-to-end**: [quickstart.md](./quickstart.md). This covers a real microphone and file, a click-track sync measurement, and Chromium's fake capture device (`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`) for a hands-free microphone run.

**Rationale**: Every requirement in the server task has an automated check, as do the sync and mapping logic. The jsdom suite stays fast and needs no native tools. The full pipeline is proven in CI, where the native tools are installed.

## R18. The catalog section

**Decision**: `CATEGORIES` gets `{ id: "sync-audio-visual", name: "Sync Audio Visual" }` as its **first** entry, so it is the first chip and the first section, above "Simulation and emergence". `CATALOG` gets one entry: `e("audio-fluid", "Audio-reactive fluid", "sync-audio-visual", "♫", "Play a song or use your microphone: the server analyses the sound with FFTW and the fluid moves to the bass, mid and treble.", …)`. It needs a catalog picture (`public/thumbs/audio-fluid.webp`, made from the demonstration pulse). Its link preview page is generated by the existing build step.

**Rationale**: The section is a category in the existing catalog, so search, filters, link previews and the "doesn't exist" fallback all work with no new code. The category list is the single place where the order is defined.
