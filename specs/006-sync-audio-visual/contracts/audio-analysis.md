# Contract: the browser analysis (framer, CPU engine, GLSL engine, dispatcher, parity)

**Implements**: spec Story 7, FR-016, FR-017, FR-031 to FR-038, SC-004, SC-012, SC-013 · **Decisions**: research R19–R24 · **Code**: `web-client/src/studio/audio/analysis/`

Added on 2026-12-12. Everything here runs in the browser and reproduces the user's `fft.c` ([fft-program.md](./fft-program.md)): 44,100 Hz, N = 1024, hop 512, a half-zero start, a symmetric Hann window and raw magnitudes. Every module except `fftGpu.js` runs in jsdom.

```text
capture.worklet ─CaptureBatch─▶ resampler (→ 44.1 kHz) ─▶ framer ─AnalysisWindow─▶ analyser ─(magnitudes, index, engine)─▶ session.onSpectrum
                                                                                       ├─ CPU engine (fftCpu): at once, in push()
                                                                                       └─ GLSL engine (fftGpu): dispatched in pump(), read back on a later pump()
                                                                                    output strictly in index order, once per index
```

## `config.js`

```js
export const ANALYSIS = Object.freeze({
  sampleRate: 44100, fftSize: 1024, hopSize: 512, bins: 513,
  window: "hann-symmetric", magnitude: "raw",
});
```

- These values equal `fft.c`'s `N`, `HOP` and `BINS`, and the server's `FFT_SIZE`, `HOP_SIZE` and `SAMPLE_RATE` default.
- A jsdom test reads `fft.c` from the repository root as text and checks `#define N 1024` and `#define HOP 512`.
- The session builds the sync clock, the feature extractor and the store from `ANALYSIS`. Before this revision they came from the server's `config` message.

## `framer.js`

```js
const framer = createFramer({ fftSize: 1024, hopSize: 512 });
const windows = framer.push(samples);  // Float32Array at 44.1 kHz, any length → AnalysisWindow[] (zero or more)
framer.reset();                        // back to zeros; the next window is index 0
```

`AnalysisWindow` = `{ index, samples: Float32Array(1024), endSample }`. `samples` is a copy the window owns, and `endSample = (index + 1) · hop`.

- The buffer starts as 1024 zeros. Each time 512 new samples have arrived, it shifts left by 512, appends them, and emits a window with the next index. So window `f` covers stream samples `[f·512 − 512, f·512 + 512)`, and its centre is sample `f·512`, exactly as in `fft.c`.
- A partial hop waits for more input. Cutting the input anywhere gives identical windows.
- The session calls `reset()` only when it starts. Pause and Play continue the same stream, because the microphone produces no samples while suspended.

**Tests**:
- The first window is 512 zeros followed by samples 0–511.
- `n` samples give `floor(n / 512)` windows.
- Feeding 1, 3, 7 or 4,096 samples at a time gives windows identical to a single push.
- Indexes are consecutive from 0.

## `fftCpu.js` (the CPU engine and the reference)

```js
const cpu = createCpuFft({ fftSize: 1024 });
cpu.analyse(samples /* Float32Array(1024) */, out /* Float32Array(513), optional */) // → raw magnitudes
export function windowTable(N)   // Float64Array: 0.5·(1 − cos(2πi/(N−1)))
export function twiddleTable(N)  // Float64Array(N): [cos, sin] of −2πm/N for m < N/2, interleaved
```

- `x[i] = samples[i] · w[i]`, computed in double precision.
- The transform is an iterative radix-2 complex FFT, decimation in time, on `Float64Array`s: a bit-reversed copy, then log₂N stages with the precomputed twiddles. It is the unnormalized forward DFT `X[k] = Σ x[n]·e^(−2πi·kn/N)`, the same as FFTW's r2c.
- Output: `out[k] = sqrt(re² + im²)` for k = 0…512, stored as float32. A full-scale sine at a bin centre reads 255.75.
- Pure and deterministic. Nothing is allocated per call when `out` is passed. The tables are built once per engine.
- The GLSL engine builds its float32 tables from `windowTable` and `twiddleTable`, so both engines share one source.

**Tests** (jsdom):
- Every frame of the parity fixture is within the bound in "Parity" below.
- A 1 kHz full-scale sine peaks at bin 23, with a raw magnitude between 0.85 × 255.75 and 255.75 (measured on `fft.c`: 247.9).
- A sine at bin 23's centre (990.5 Hz) reads 255.75 ± 0.5.
- Silence gives every value under 1e-3.
- A constant 1.0 gives 511.5 at bin 0.
- The same input gives the same output (determinism).

## `fftGpu.js` and `fftShaders.js` (the GLSL engine)

```js
const eng = createGpuFft(gpu /* the visualization's toolkit handle */, { fftSize: 1024, maxRows: 32, maxInFlight: 3 });
eng.available            // false on WebGL 1, without caps.floatTarget, after a failed self-test, or while lost
eng.reason               // null | "no-webgl2" | "no-float-targets" | "self-test" | "lost"
eng.selfTest()           // → boolean; one-time synchronous check (below); sets available / reason
eng.dispatch(windows)    // AnalysisWindow[] with length ≤ maxRows → boolean (false while maxInFlight dispatches are pending, or lost)
eng.poll()               // → [{ index, magnitudes: Float32Array(513) }] for finished dispatches, oldest first; never blocks
eng.inFlight             // indexes dispatched and not yet returned
eng.onLost(cb); eng.onRestored(cb)  // forwarded from gpu.onLost / gpu.onRestored
eng.destroy()            // deletes its targets, read-back buffers and fences
```

### Resources

All targets are RGBA32F with nearest filtering, made with the toolkit's `target` and `pair`.

| Name | Size | Content | Notes |
|---|---|---|---|
| `SAMPLES` | 256 × `maxRows` | 4 consecutive samples per texel; row = window | uploaded each dispatch with `gpu.upload(target, data, { x: 0, y: 0, w: 256, h: rows })` |
| `WIN` | 256 × 1 | the window table, 4 values per texel | `data` + `keepData: true`, so it is re-seeded after a restore |
| `TW` | 512 × 1 | `(cos, sin)` of −2πm/1024 in `.xy` | `data` + `keepData: true` |
| complex pair | 1024 × `maxRows` | `(re, im)` in `.xy` | ping-pong |
| `MAG` | 129 × `maxRows` | bins 4q…4q+3 in `.xyzw`; bins past 512 are 0 | read back asynchronously |

The tables are computed in double precision on the CPU and rounded to float32 once. The shaders call no `sin` or `cos`.

### Passes (one dispatch, `rows` = number of windows)

Each pass draws with the viewport `[0, 0, width, rows]`, so only the used rows are computed.

| # | Program (`glsl: 300`) | Reads | Writes | Uniforms |
|---|---|---|---|---|
| 1 | `fft:first` | `SAMPLES`, `WIN` | `pair.write` | `uHalf = 512` |
| 2–10 | `fft:stage` | `pair.read`, `TW` | `pair.write` | `uP = 2, 4, …, 512`; `uHalf = 512` |
| 11 | `fft:magnitude` | `pair.read` | `MAG` | — |
| — | `gpu.readbackAsync(MAG, { x: 0, y: 0, w: 129, h: rows })` | | a pixel-pack buffer | — |

The pair swaps after each pass from 1 to 10.

`fft:stage` computes one output value per fragment (research R20):

```glsl
uniform highp sampler2D uIn;   // complex values in .xy, one row per window
uniform highp sampler2D uTw;   // e^(−2πi·m/N) in .xy, m = 0 … N/2 − 1
uniform int uP;                // 2, 4, …, N/2
uniform int uHalf;             // N/2
out vec4 fragColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int j = c.x;
  int r = j & (2 * uP - 1);
  int k = r & (uP - 1);
  int i = ((j >> 1) & ~(uP - 1)) + k;                               // ⌊j / 2p⌋·p + k
  vec2 x0 = texelFetch(uIn, ivec2(i, c.y), 0).xy;
  vec2 x1 = texelFetch(uIn, ivec2(i + uHalf, c.y), 0).xy;
  vec2 w  = texelFetch(uTw, ivec2(k * (uHalf / uP), 0), 0).xy;      // e^(−2πi·k/2p)
  vec2 t  = vec2(w.x * x1.x - w.y * x1.y, w.x * x1.y + w.y * x1.x);
  fragColor = vec4(r < uP ? x0 + t : x0 - t, 0.0, 0.0);
}
```

- `fft:first` is the case p = 1, so k = 0 and w = 1. It reads windowed samples directly: `s(n) = texelFetch(uSamples, ivec2(n >> 2, row), 0)[n & 3] · texelFetch(uWin, ivec2(n >> 2, 0), 0)[n & 3]`, with `x0 = s(i)`, `x1 = s(i + 512)` and `i = j >> 1`.
- `fft:magnitude`: texel `q` of a row writes `vec4(|X[4q]|, |X[4q+1]|, |X[4q+2]|, |X[4q+3]|)`, where `|X| = sqrt(re² + im²)` and bins past 512 are 0.
- After pass 10, `pair.read` holds X[0…1023] of each row in natural order.

### Dispatch and poll

- `dispatch()` packs the windows into one `Float32Array(256 · 4 · rows)`, uploads it, runs passes 1–11, starts the read-back, and records `{ handle, indexes }`.
- `poll()` calls `handle.poll()` on the oldest record and returns its rows as 513-value arrays (bins 0–512 of each 516-float row), in index order. It stops at the first record that is not finished.
- **GL state**: every draw goes through the toolkit's `draw()`, which sets framebuffer, viewport, program, textures and blend. The read-back unbinds its pixel-pack buffer. Nothing else is left bound.

### Self-test

`selfTest()` runs a synchronous check, once at start and once after each restore:
1. It takes frame 10 of the parity signal (`testSignal.js`).
2. It dispatches that frame, then uses the toolkit's synchronous `readback(MAG)`.
3. It compares the result with `createCpuFft().analyse()` on the same window, using the parity bound below.

On failure, it sets `available = false` and `reason = "self-test"`. Without WebGL 2, `reason` is `"no-webgl2"`; without `caps.floatTarget`, it is `"no-float-targets"`. In both of those cases the engine is never available.

### Context loss

- **On `gpu.onLost`**: `available = false`, `reason = "lost"`. Every in-flight handle's `poll()` returns null, and the analyser re-analyses those windows on the CPU.
- **On `gpu.onRestored`**: the targets rebuild on first use, with `WIN` and `TW` re-seeded through `keepData`, and the read-back buffers are recreated. The analyser then calls `selfTest()` on its next `pump()`.

### Tests (GPU suite, `audioAnalysis.gpu.test.js`)

- For every frame of the parity signal, in batches of 1, 2, 7 and 32 rows, the GLSL engine's output equals the CPU engine's within the parity bound.
- `poll()` returns the windows of each dispatch in index order, usually on the next animation frame (on SwiftShader on 2026-12-12: a median of 1 frame, at most 3 for 145 of 148 dispatches, 4 at worst). With 3 dispatches pending, `dispatch()` returns false. The test waits by time, not by a frame count: when the whole GPU project runs, its files share one software renderer, and a read-back can wait there behind another file's work for many seconds.
- `selfTest()` passes on SwiftShader.
- `WEBGL_lose_context.loseContext()` during a dispatch: `available` becomes false and `poll()` returns nothing for that dispatch. After `restoreContext()` and a self-test, the engine works again and its output still matches.
- With WebGL 1 forced (`__VIZ_GL_VERSION__ = 1`), `available` is false and `reason` is `"no-webgl2"`.

## `analyser.js` (engine choice, order, fallback)

```js
const analyser = createAnalyser({
  config: ANALYSIS,
  cpu: createCpuFft({ fftSize: 1024 }),
  gpu: createGpuFft(gpu) | null,       // null: the visualization passed no GL context
  force: "auto" | "cpu",               // "cpu" from the page address ?fft=cpu
  now: () => performance.now(),        // ms; injected so tests control time
  takeoverMs: 100,
  maxBacklogS: 2,
  onSpectrum: (magnitudes, index, engine /* "gpu" | "cpu" */) => {},
  onDrop: ({ frames }) => {},          // windows that will never produce a spectrum (safety valve)
});
analyser.push(window);   // from the framer
analyser.pump();         // once per animation frame (see "Pumping")
analyser.engine          // "gpu" | "cpu"
analyser.reason          // null | "forced" | "no-gpu" | "no-webgl2" | "no-float-targets" | "self-test" | "lost"
analyser.stats           // { analysed, onGpu, onCpu, inFlight, dropped, takeovers }
analyser.destroy();
```

**Rules**:
1. **Choice at creation**. The engine is the GPU when `force` is `"auto"`, `gpu` is given and `gpu.selfTest()` passes. Otherwise it is the CPU, and `reason` says why. `"no-gpu"` means no GL context was passed; the readout then shows plain "CPU".
2. **`push(window)`** records `queuedAt = now()` and keeps the window until its spectrum has been emitted.
   - On the CPU engine, the window is analysed at once and delivered.
   - On the GPU engine, it is appended to `pending`. Then the **takeover check** runs: if the oldest undelivered window (pending, or in flight) is more than `takeoverMs` old, every undelivered window is analysed on the CPU, in index order, and delivered, and `takeovers` is incremented. GPU results that arrive later for those indexes are ignored (rule 4).
3. **`pump()`**:
   - If the engine was lost and has been restored, it runs `selfTest()` and switches back to the GPU when the test passes.
   - It then delivers everything `gpu.poll()` returns.
   - Finally, while `pending` is not empty and `gpu.dispatch(pending.slice(0, maxRows))` returns true, it removes those windows from `pending`.
4. **Delivery and order**: results are stored by index. While the result for `nextIndex` is present, it is emitted through `onSpectrum` and `nextIndex` advances. A result for an index below `nextIndex`, or one already stored, is dropped. Emitted indexes therefore increase strictly and never repeat.
5. **Context loss** (`gpu.onLost`): the engine becomes `"cpu"` with reason `"lost"`, and every undelivered window is analysed on the CPU at once. Rule 3 handles the return to the GPU.
6. **Safety valve**: if the undelivered windows span more than `maxBacklogS` seconds (172 windows), the oldest are dropped. `onDrop({ frames: n })` is called, and `nextIndex` skips them. The session passes this to `clock.noteDropped({ frames: n })`, so later timestamps stay right. This cannot happen while the CPU engine works, because it is synchronous.
7. **Pumping** is driven by the visualization through the session or controller, once per animation frame: in the first `step()` of a frame, or in `render()` when the frame had no step (speeds below 1×). In a hidden tab nothing pumps, so rule 2's takeover keeps the analysis going on the CPU.
8. **`destroy()`** calls `gpu.destroy()`, clears every queue, and emits nothing more.

**Readout `engine` text** (the Analysis panel, FR-037):

| State | Shown |
|---|---|
| GPU | `GPU (GLSL)` |
| CPU, `forced` | `CPU (?fft=cpu)` |
| CPU, `no-gpu` | `CPU` |
| CPU, `no-webgl2` | `CPU (no WebGL 2)` |
| CPU, `no-float-targets` | `CPU (no float render targets)` |
| CPU, `self-test` | `CPU (graphics self-test failed)` |
| CPU, `lost` | `CPU (graphics context lost)` |

**Tests** (jsdom, with a fake GLSL engine whose dispatches finish after a scripted number of polls, possibly out of order, and which can be lost or restored):
- The output has every index exactly once, in order, whatever the completion order.
- With `now()` advanced by 150 ms and no `pump()`, the next `push()` analyses every undelivered window on the CPU, and later GPU results for them are ignored.
- Loss with 3 dispatches in flight: those windows come from the CPU, with no gap and no repeat. After a restore and a passing self-test, new windows go to the GPU.
- A failing self-test leaves the engine on the CPU with reason `"self-test"`.
- `force: "cpu"` never touches the GPU engine.
- The safety valve drops the oldest windows and reports them with `onDrop`.
- `stats` counts per engine, and `destroy()` stops all output.

## `testSignal.js` and the parity fixture

```js
export const PARITY_SAMPLES = 44100;
export function paritySignal() // → Float32Array(44100), the same bits in every JavaScript engine
```

The signal is built from one segment after another:

| Samples | Segment |
|---|---|
| 0–2,204 | digital silence |
| 2,205–8,819 | white noise, RMS −30 dBFS |
| 8,820–13,229 | impulse train, one impulse every 441 samples (100 Hz), amplitude 0.5 |
| 13,230–17,639 | square wave, period 100 samples (441 Hz), amplitude 0.25 |
| 17,640–24,254 | triangle sweep from 200 Hz to 3 kHz (32-bit fixed-point phase accumulator) |
| 24,255–33,074 | room tone: the noise floor alone |
| 33,075–44,099 | "voiced": a pulse train with a period of 315 samples (140 Hz) through two resonators near 700 Hz and 1,200 Hz, peaking near −12 dBFS |

Every segment after the silence sits on seeded white noise at an RMS of −70 dBFS. Without it, bins would fall to rounding noise, where flatness and the other log-based features are unstable.

The room tone sets a low noise floor, so the voice detector (FR-021) opens during the voiced segment. That gives the parity check real `voiceActive` and `voiceOnset` frames to compare. The noise start gives bass onsets.

The code uses only `+ − × ÷`, comparisons, `Math.imul` and a 32-bit PRNG (mulberry32, seed `0x5A17`). All constants, including the resonator coefficients, are numeric literals, and there is no `Math.sin`, `cos`, `exp`, `log`, `pow` or `random`. That makes the float32 samples bit-identical in Node, jsdom and every browser.

**The fixture**:
- `web-client/src/__tests__/fixtures/fftc-parity.f32` holds `fft.c`'s output for `paritySignal()`: 86 frames × 513 float32, little-endian, 176,472 bytes.
- `fftc-parity.json` records `{ "frames": 86, "bins": 513, "sha256": "<of the .f32>", "signal": "paritySignal@1", "fftC": "<sha256 of fft.c>" }`.
- It is generated by `server/test/manual/makeFftFixture.js` (`node server/test/manual/makeFftFixture.js [--fft <path>]`). The script imports `testSignal.js` by relative path and pipes the signal through the real binary.
- `server/test/native/fftFixture.test.js` runs the current `fft` on the same signal and checks it against the committed file within `1e-4 + 1e-6·|value|`. That tolerance allows only last-bit differences, which FFTW can produce when it picks different SIMD code on another CPU. The test also checks that the file's SHA-256 matches the sidecar. It skips without the binary and fails without it when `REQUIRE_NATIVE=1` (CI).
- When `fft.c` changes on purpose, regenerate the fixture and commit both files.

**Parity bounds** (FR-033, SC-012):

| Compared | Bound |
|---|---|
| Spectrum, per bin (raw scale: full-scale sine = 255.75) | `|a − b| ≤ 1e-3 + 1e-4·|b|`, with `b` the reference |
| Feature levels (`bass`, `mid`, `treble`, `power`, `voice`, the 32 bands) | within 0.001 |
| `centroid` | within 1 Hz |
| `onset`, `voiceActive`, `voiceOnset` | identical on every frame |

**Where each comparison runs**:
- jsdom: the CPU engine against the fixture (spectra and features).
- GPU suite: the GLSL engine against the CPU engine, on the same signal and in the same batch sizes as above.
