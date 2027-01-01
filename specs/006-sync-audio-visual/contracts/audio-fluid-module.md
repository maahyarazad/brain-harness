# Contract: the "Audio-reactive fluid" module, the catalog section, and the shell additions

> **Since 2026-12-31** sounds and music count, not only a voice: [sound-detection.md](../../009-sound-kaleidoscope-downloads/contracts/sound-detection.md). What the fluid does with the levels is unchanged; read "voice" below as "sound".

**Implements**: spec FR-013, FR-014, FR-021 to FR-025, FR-029, FR-030 · **Decisions**: research R13–R16, R18; revision R19, R22, R27, R29 · **Code**: `web-client/src/studio/visualizations/audioFluid/`, `visualizations/fluid/gpu.js`, `catalog.js`, `components/Viewer.jsx`, `core/moduleContext.js`

> **Revised 2026-12-12.**
> - The fluid no longer needs the server. Its session analyses in the browser, on the fluid's own GL context when it can ([audio-analysis.md](./audio-analysis.md)).
> - The instance's session handling moved to `audio/audioController.js`, and the level-following rules of §5 moved to `audio/levels.js`. Both are specified in [audio-client.md](./audio-client.md).
> - The "WebSocket /fft (PCM)" panel became "Analysis". The catalog summary and `howItWorks` no longer mention the server or FFTW.
> - The mapping, the splats and the picture are unchanged.

## 1. Catalog

```js
export const CATEGORIES = [
  { id: "sync-audio-visual", name: "Sync Audio Visual" },   // NEW, first
  { id: "simulation", name: "Simulation and emergence" },
  …
];
// CATALOG, first line:
e("audio-fluid", "Audio-reactive fluid", "sync-audio-visual", "♫",
  "Play a song or use your microphone: the server analyses the sound with FFTW and the fluid moves to the bass, mid and treble.",
  () => import("./visualizations/audioFluid/index.js")),
```

- **Since 2026-12-12** the summary is "Speak or sing into your microphone: your browser analyses your voice on the graphics card and the fluid moves with it." The second entry of the section, `audio-dunes`, follows this one ([audio-dunes-module.md](./audio-dunes-module.md)).
- `public/thumbs/audio-fluid.webp` (320 × 240, at most 30 KB), made on `/studio/__thumbnails` from `thumbnail: { steps: 180 }` (the demonstration pulse, R16). The picture is unchanged.
- Tests that count catalog cards change from 24 to 25 (`studio.test.jsx`, `openGraph.test.js`). A new test checks that the first category chip and the first section are "Sync Audio Visual".

## 2. Module declaration (`audioFluid/index.js`)

```js
export default {
  id: "audio-fluid",
  name: "Audio-reactive fluid",
  howItWorks: "…plain-language explanation: the sound goes to the server, FFTW splits it into frequencies 86 times a second, " +
              "bass makes surges, mid keeps a swirl turning, treble scatters sparks, the colour follows how bright the sound is…",
  animated: true, random: true, interactive: true, multiTouch: true, stepsPerFrame: 1,
  // Revised after testing: microphone only, voice only, palette only.
  actions: [ /* data-model.md §3.3: mic, stop, download */ ],
  knobs:   [ paletteKnob("palette", "magma"), /* hidden: demo (catalog picture only) */ ],
  presets: [],          // no presets and no sweep: sweep.contract.test.js exempts this module
  random: false,        // no seed box
  thumbnail: { values: { demo: true }, steps: 180 }, // the hidden demo setting turns the pulse on for the picture only
  // no `quality`: no Quality choice; the fluid runs at Medium
  create(canvas, config, ctx) { /* §4 */ },
};
```

The existing contract tests (`modules.contract.test.js`, `sweep.contract.test.js`, `quality.catalog.test.js`, `savedReplay.test.js`, `thumbnailFiles.test.js`) must pass for it unchanged. `create()` must not touch audio, the network or the microphone. Those start only from an action, so jsdom and the thumbnail page work.

**2026-12-12**: `howItWorks` replaces "The sound is sent to this site's server, where the FFTW library splits it into frequencies 86 times a second; nothing is stored there." with "Your browser splits the sound into frequencies 86 times a second, on your graphics card when it can; nothing is sent anywhere." The rest of the text is unchanged.

## 3. Change to the fluid simulation (`fluid/gpu.js`)

```js
export function createFluidInstance(canvas, gpu, config, ctx, { opening = true } = {})
// returned instance gains:
inject(splats)   // queue Splat[] ({ x, y, dx, dy, color, gain?, radiusScale? }, x/y in 0..1, y up); applied at the next flush
```

- `opening: false` skips the opening splashes at creation and on `reset()`: `reset()` clears and leaves the fluid empty.
- `inject` reuses the existing `queue()`, including its `MAX_PENDING` cap, and the existing stability limits. It does not draw on its own: the splats are applied at the next `step()` or `render()`, which the loop always runs, so no extra display pass is spent per frame.
- With the defaults (`opening: true`, no `inject` calls) the fluid simulation behaves exactly as today. Its jsdom and GPU tests are not changed.

## 4. Instance behaviour (`audioFluid/index.js` + `instance.js`)

`create()` opens the GPU exactly as the fluid does (`openGpu(canvas, { need: ["halfFloatTarget"], … })`). Without a GPU, it returns the same unsupported instance, with the fluid's message. No action starts audio in that state, because the action bar is hidden for unsupported instances.

**Since 2026-12-12**, `create()` passes the toolkit handle on: `createAudioFluidInstance({ config, ctx, fluid, controller: createAudioController({ ctx, analysisGpu: gpu }) })`. The analysis therefore runs on the fluid's own context when it is WebGL 2 with float targets, and on the CPU otherwise (WebGL 1 included). The instance calls `controller.pump()` in its first `step()` of an animation frame, or in `render()` if the frame had no step. It takes frames with `controller.takeFrames(values)`. Actions, `setPlaying`, messages and the panels go through the controller.

| Method | Behaviour |
|---|---|
| `step()` | 1. Take the features due now: `session.takeDue()` when a session is playing; with no source, nothing (so the fluid settles and empties), or the next `demo` frame if the hidden `demo` setting is on (catalog picture only). 2. `mapping.step(features, values, ctx.rng)` → `Splat[]` (at most 12). The demo is at 40% strength. 3. `fluid.inject(splats)`. 4. `fluid.step()`. Features are taken once per animation frame; extra steps in the same frame (speed > 1×) get none. |
| `render()` | `fluid.render()`, then a readout update (at most 4 per second, data-model.md §3.5) |
| `update(cfg, changed)` | update the mapping parameters, then `fluid.update(cfg, changed)` |
| `reset()` | `fluid.reset()` (empty), then reset the mapping state. The audio session is untouched. |
| `pointer(ev)` | `key` events for the action keys (`m`, `f`, `s`, `d`) run the action and return `true`; other keys return `false`; every other event goes to `fluid.pointer(ev)` (stirring) |
| `action(id)` | data-model.md §3.3. `mic` and `file` stop any current session, create a new one, call `ctx.requestPlay()`, and `await session.start()`. Failures go to `ctx.showMessage` with "Try again" where the code allows (audio-client.md). |
| `setPlaying(playing)` | **new optional hook**: `session.play()` or `session.pause()` |
| `resize()`, `setQuality()` | delegate to the fluid |
| `destroy()` | `session.stop()`, then `fluid.destroy()`, and remove the hidden file input |

At creation, if `AudioContext` or `AudioWorkletNode` is missing, the instance shows the `unsupported` message from audio-client.md (Story 5 scenario 5). The demonstration pulse still runs, and the `mic` and `file` actions show the same message again.

Readouts (about twice a second), in two panels that stay on the page from the moment the visualization opens. Missing values are null, which shows as a dash:
- **Microphone** panel, below the playback controls (`ctx.reportDetails({ slot: "controls", ... })`): `{ source, latencyMs, bass, mid, treble, framesPerSecond }`. `source` is `NO_SOURCE` when there is no microphone. The levels and `framesPerSecond` are null unless audio is streaming (session state `playing`). `latencyMs` keeps its last value after Stop.
- **WebSocket /fft (PCM)** panel, below the status line: `{ connection, requestsSent, responsesReceived, waiting, waitingMs, dropped }`. **Replaced 2026-12-12** by the **Analysis** panel, `{ engine, analysed, onGpu, onCpu, inFlight, dropped }`, reported by the controller ([audio-client.md](./audio-client.md#audiocontrollerjs-new-research-r29)).

The module calls no `ctx.reportStats`, so its status line carries notices only.

## 5. Mapping (`audioFluid/mapping.js`, pure)

```js
const m = createMapping();
const splats = m.step(frames /* FeatureFrame[] due this step, possibly empty */, values /* knob values */, rng, { strength = 1, colorAt });
m.reset();
```

- **2026-12-12**: the hold, the voice-only rule, the noise gate, Sensitivity and Smoothing (the next five bullets) now live in `audio/levels.js`, unchanged, so the dunes share them. The splat rules stay here.
- The newest frame in `frames` updates the levels. With none, the last levels are held for up to 15 steps (a quarter of a second), then dropped. An `onset` in any of the frames triggers the bass surge once.
- Voice only: a frame with `voiceActive: false` counts as quiet, and surges come from `voiceOnset` (frames without these fields, such as the demo's, count as voice and use `onset`).
- Noise gate (`noiseGate`, dBFS, default −45; no longer a setting, so always the default): while the frame's total `power` is under it, every level counts as 0 and onsets are ignored, so the fluid settles and empties. It opens at the gate and closes 3 dB below it. Bands under the gate count as 0 too.
- Sensitivity: `auto` measures each level against its running peak on the fixed (dB-linear) scale: `lo = max(peak − 0.5, gate)`, `hi = max(peak, lo + 0.25)`, `clamp((level − lo) / (hi − lo))`. So the 30 dB below the peak span 0–1 and a constant dB offset (a quieter recording) cancels out, but nothing under the gate counts and at least 15 dB above the bottom is needed for "full": quiet sound is never stretched to full strength. The peak falls 30 dB in 10 s. `low`, `medium` and `high` multiply the fixed-scale level by 0.6, 1 and 1.8. The result is clamped to 0–1, and levels under 0.02 count as silence.
- Smoothing: attack time constant 30 ms. The release time constant is `30 ms + smoothing × 600 ms`, with steps counted as 1/60 s each.
- Splats: as in research R13. Bass surge 3 splats (radius ×1.8). Sustained bass > 0.5: one splat every 4 steps (radius ×1.2). Mid orbit: 1 splat per step (radius ×0.8), angle += `mid × midSwirl × 0.05`. Treble: `round(treble² × 4 × trebleSparkle)` splats (radius ×0.35). Each is scaled by its knob, and a knob at 0 produces none of its splats. Ink: `gain = (0.4 + 1.6 × power) × strength × k`, with `k` = 4 for a surge, 1 for the sustained lift and a spark, and 0.5 for the orbit (it adds a splat every step). All levels < 0.02: no splats. The constants are exported from `mapping.js` (`SURGE`, `SUSTAIN`, `ORBIT`, `SPARK`).
- Colour: `colorFrom = "brightness"` gives `colorAt(clamp(log2(centroid/100)/log2(80), 0, 1))`; `"cycle"` uses the fluid's `strokeColor(n, colorAt)`.
- Deterministic: the same frames, values and seeded `rng` give the same splats. Nothing here uses `Math.random` or a clock.

**Tests** (`__tests__/studio/audioFluid/mapping.test.js`): silence gives `[]`. An onset frame gives 3 surge splats in the lower half, and none on the next step. Each knob at 0 removes its splats. The splat count never exceeds 12, even at all knobs 2 with full levels. Auto sensitivity makes a −30 dB copy of a sequence produce the same splat count after 2 s. Brightness colour moves along the palette with the centroid. Determinism holds.

## 6. Demonstration pulse (`audio/demo.js` since 2026-12-12, moved from `audioFluid/demo.js`; pure; catalog pictures only)

`demoFrame(stepIndex, seed) → FeatureFrame`, with the timestamp at `stepIndex / 60`. It gives a bass onset every 45 steps (0.75 s), `mid = 0.5 + 0.3·sin(2π·step/600)`, `treble = 0.15`, and a centroid drifting 300 Hz → 3 kHz → 300 Hz over 20 s, with seed-determined phases. Tests: determinism, and an onset exactly every 45 steps.

## 7. Shell additions (studio)

| Addition | Where | Contract |
|---|---|---|
| `instance.setPlaying?.(playing)` | `Viewer.jsx` `onPlay` and `onPause` | Called after the loop changes state on the visitor's Play or Pause. **Not** called for the hidden-tab pause or the reduced-motion start. Modules without it are unaffected. |
| `ctx.requestPlay()` | `moduleContext.js` (`onPlayRequest`) → `Viewer.jsx` | Plays the loop if paused (and calls `setPlaying(true)`). Does nothing if already playing or if the context is disposed. |

**Tests** (`viewerContract.test.jsx` additions): Play and Pause buttons call `setPlaying(true/false)` once each. A `visibilitychange` to hidden does not call it. `ctx.requestPlay()` starts a paused loop under reduced motion. Existing modules (no `setPlaying`) behave as before.

## 8. GPU test (`__tests__/gpu/audioFluid.gpu.test.js`)

Using the existing harness: create the module with a stub session that yields a fixture of 120 feature frames (2 s: silence, one onset, mid swirl, treble). **Since 2026-12-12**, the stub is injected through the controller's `createSession` and implements `pump()` and `analysis` instead of `requests`. Check that:
- after the onset step, the dye field's total in the lower half rises by more than ×3 over silence;
- after 4 s of silent frames, total dye falls below 20% of its peak at the default `densityDissipation`;
- no field value is NaN or infinite at all-knobs-maximum with full-level input for 600 steps.
