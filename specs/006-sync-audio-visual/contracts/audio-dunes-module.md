# Contract: the "Audio-reactive dunes" module

> **Since 2026-12-31** sounds and music count, not only a voice: [sound-detection.md](../../009-sound-kaleidoscope-downloads/contracts/sound-detection.md). What the dunes do with the levels is unchanged; read "voice" below as "sound", and `voiced` as `sounding`. `bands` is the spectrum above the background.

**Implements**: spec Story 8, FR-039 to FR-045, SC-014, SC-015 · **Decisions**: research R25, R26, R28, R29 · **Blueprint**: `dunes-glsl-architecture.pdf` at the repository root, cited below as "BP §n" · **Code**: `web-client/src/studio/visualizations/audioDunes/`

Added on 2026-12-12. The blueprint describes a page background that is scroll-driven and sits over CSS layers. This module keeps the blueprint's passes, numbers and checks, and adapts them to the studio's module rules (research R26). The voice drives it, through the same microphone pipeline and voice detector as the audio-reactive fluid.

> **Changed 2026-12-29 (specs/007 FR-016 to FR-018): each range of sound moves its own sand.** Where the text below differs, this holds.
> - **Drive (§9)**: `{ bass, mid, treble, bands, voiced }`, each level 0 to 1 and 0 when quiet. `lift`, `burst` and `sparkle` are gone; glints sparkle with `treble`.
> - **Frame (§5)**: `uAudio` is bass, middle, treble, unused. `uAnim.x` is unused.
> - **Constants (§4)**: `REST_LIFT`, `BASS_GRAINS`, `BASS_EVERY`, `BASS_TRIES`, `BASS_SIZE`, `NEAR_END`, `MID_END`, `GROUP_BLEND`, `MID_SHARE`, `TREBLE_SHARE`, `HOP_HEIGHT`, `HOP_RATE` and `HOP_GLOW` replace `BURST_HEIGHT` and `BURST_DEPTH`.
> - **Pass 4 (§7)** places the bass grains (every `BASS_EVERY`th) in the closest sand in view and uses nothing from the voice. **Pass 5** draws each grain at `restHeight + grainHop`.
> - **Reference (§12)**: `grainHop` and `isBassGrain` repeat the shader's functions. **Tests (§15)**: 5 and 9 are rewritten, and 11 and 12 are new.

> **Changed 2026-12-29** (`specs/007-kaleidoscope-random`, Stories 4 and 5). This note overrides the sections below where they differ:
>
> - **Drive (§9)**: `{ lift, burst, sparkle, bands, voiced }`. `speed`, `swell` and `tint` are gone. `lift` is 0.05 → 1 from `max(mid, 0.7 · bass)`.
> - **Camera (§8, §10)**: `camera.advance(dt)` takes no drive. It moves `LANDSCAPE_SPEED` (0.6 units/s) along +z at the constant `CAMERA_HEIGHT` (3.4), above the highest possible sand (2.39).
> - **Constants (§4)**: `W_SPEED`, `FOLLOW_*`, `CALM_SPEED`, `MAX_SPEED`, `SPEED_EASE_S` and `TINT_SHIFT` are gone. The waves do not drift.
> - **Frame block (§5)**: `uAudio.z` and `uAudio.w` are unused (0). `palette(t)` samples at `t`, unshifted.
> - **Palettes (§2, §5)**: the knob offers `DARK_DUNE_OPTIONS` only: `dusk` (default, darkened), `midnight`, `charcoal`, `umber`. Up to `PAL_LIT`, their luma stays at or under 70 of 255 with the sheen; only the dust is lighter.
> - **Texts (§1, §2)**: see `catalog.js` and `index.js`.
> - **Tests**: a loud and a silent run draw the same terrain bytes; no sky or sand pixel is over a luma of 70 in any palette.

## 1. Catalog

```js
// CATALOG, directly after "audio-fluid":
e("audio-dunes", "Audio-reactive dunes", "sync-audio-visual", "∽",
  "Speak or sing into your microphone: your voice flies you over glowing sand dunes, analysed on your graphics card.",
  () => import("./visualizations/audioDunes/index.js")),
// and the fluid's summary becomes:
// "Speak or sing into your microphone: your browser analyses your voice on the graphics card and the fluid moves with it."
```

- The catalog picture is `public/thumbs/audio-dunes.webp` (320 × 240, at most 30 KB). It is made on `/studio/__thumbnails` from `thumbnail: { values: { demo: true }, steps: 240 }`.
- Card counts go from 25 to 26 (`studio.test.jsx`, `openGraph.test.js`). The section test checks the order: the fluid, then the dunes.

## 2. Module declaration (`index.js`)

```js
export default {
  id: "audio-dunes",
  name: "Audio-reactive dunes",
  howItWorks:
    "Press Microphone, allow access, and speak or sing: your voice flies you over the dunes. " +
    "Your browser splits the sound into frequencies 86 times a second, on your graphics card when it can; nothing is sent anywhere. " +
    "Only voice counts: fans, hum, claps and hiss are ignored, and when you are quiet the flight glides calmly and the dust settles. " +
    "Talking speeds the flight up, each syllable kicks up a puff of dust, bright 's' and 't' sounds make glints sparkle, " +
    "low voices swell the dunes, and the colours follow how bright your voice is. " +
    "The dunes are drawn one screen column at a time from a horizon that hides whatever lies behind a nearer crest, " +
    "with up to 110,000 grains of dust that never leave the graphics card.",
  animated: true, random: false, interactive: true, multiTouch: false, stepsPerFrame: 1,
  actions: [   // the fluid's actions: same ids, labels, keys
    { id: "mic", label: "Microphone", title: "Listen to the microphone (M)", key: "m" },
    { id: "stop", label: "Stop", title: "Stop listening (S)", key: "s" },
    { id: "download", label: "Download data", title: "Save the analysed sound as JSON (D)", key: "d" },
  ],
  knobs: [
    paletteKnob("palette", "dusk", { options: [DUSK_OPTION, ...VIVID_PALETTE_OPTIONS, ...PALETTE_OPTIONS] }),
    { key: "demo", label: "Demonstration drive", type: "toggle", default: false, hidden: true }, // catalog picture only
  ],
  presets: [],
  thumbnail: { values: { demo: true }, steps: 240 },
  create(canvas, config, ctx) { /* §8 */ },
};
```

- There is no `quality` and no `sweep`. `sweep.contract.test.js` exempts `audio-dunes`, as it exempts `audio-fluid`.
- The existing contract tests (`modules.contract.test.js`, `savedReplay.test.js`, `thumbnailFiles.test.js`, `quality.catalog.test.js`) must pass unchanged. In jsdom, `openGpu` returns null and `create()` returns the unsupported instance (§14).
- `create()` starts no audio and no analysis.
- `core/palettes.js` gains `"dusk"` (label "Dusk"). It is a five-colour palette made to reproduce the blueprint's look at the sample positions of §5: night navy, deep violet, dusk purple, rose, pale sand. It is offered first by the dunes only, so the other modules' palette lists do not change.

## 3. Files and program assembly

| File | From | Used by |
|---|---|---|
| `shaders/common.glsl` | BP §3.1 | prepended to every program: the `Frame` block, `terrain()` (four waves with one `vec4` `sin`/`cos`: height and both slopes), `light()` (soft diffuse plus a crest sheen with exponent 16), `stepDepth(k)`, `encodeY()`/`decodeY()`, the PCG hash, `palette(t)` |
| `shaders/fullscreen.vert.glsl` | BP §3.1 | columns, occlusion, surface, composite, present, spectrum |
| `shaders/columns.frag.glsl` | BP §4 | pass 1 |
| `shaders/occlusion.frag.glsl` | BP §4 | pass 2 |
| `shaders/surface.frag.glsl` | BP §4 | pass 3 |
| `shaders/particles.update.vert.glsl` | BP §5.1 | pass 4 (transform feedback, with an empty fragment shader) |
| `shaders/particles.draw.vert.glsl` | BP §5.2 | pass 5 |
| `shaders/motes.vert.glsl` | BP §5.3 | pass 6 |
| `shaders/sprite.frag.glsl` | BP §5.2 | passes 5 and 6 |
| `shaders/composite.frag.glsl` | BP §6 | pass 7 |
| `shaders/present.frag.glsl` | **new** (research R26) | pass 8: sky, the layer, vignette → canvas |
| `shaders/spectrum.frag.glsl` | **new** (research R26) | the band envelope pass |

- `renderer.js` imports each file with Vite's `?raw` suffix (BP §3.2). Each program is `gpu.program(name, constants + common + stage, { glsl: 300, vertex, transformFeedback })`. `constants` is `glslConstants(config)`, "generated from config.js, so JavaScript and GLSL can never disagree" (BP §3.2). That makes 9 programs from 12 files, all created in `create()` order.
- The toolkit compiles each program on first use. Compiling in parallel (BP §3.2, `KHR_parallel_shader_compile`) is a possible later optimization, not a requirement.

## 4. `config.js` (the single source of truth; BP §7, §9)

| Name | Value | Source |
|---|---|---|
| `STEPS` | 220 | BP §3.2 |
| `Z_NEAR`, `Z_FAR` | 1.1, 85; `z_k = 1 / (1/1.1 + (1/85 − 1/1.1)·k/219)`, evenly spaced in inverse depth | BP §4 |
| `W_AMP` | `vec4(1.15, 0.8, 0.3, 0.14)` | BP §3.2 |
| `W_DIR`, `W_LEN` (directions and wavelengths) | 15°, 37°, −61°, 113°, measured from the flight direction (+z) toward +x, so the long crests lie across the view as in Fig. 3c (`W_KX = k·sin θ`, `W_KZ = k·cos θ`; at exactly 0° the main wave is constant along each far depth step and the far horizon turns into flat-topped mesas); 22, 13, 6.5, 3.1 units | not given: tuned by eye against BP Fig. 3c and Fig. 4 |
| `W_SPEED` (drift of each wave, rad/s) | 0.05, 0.08, 0.13, 0.21 | not given ("wave time", BP §2); tuned by eye |
| `LIGHT` | `normalize(0.55, 0.42, 0.72)`: toward the light, ahead and to the right and fairly low, so the slopes facing the camera are in shade and the crests catch the light | not given; tuned |
| `SHEEN_POWER` | 16 | BP §4 |
| `CELL` | 4 px (one `SURF` texel per 4 × 4 px) | BP §3.1, §9 |
| Row encoding | 16-bit fixed point in the red and green channels of RGBA8: −1024 to 7168 px in 0.125 px steps; read with `texelFetch` | BP §7 |
| `SEARCH_PROBES` | 9 | BP §4 |
| `HIDE_TOLERANCE_PX` | 1.2 | BP §5.2 |
| `BLUR_KERNEL`, `BLUR_OFFSET`, `BLUR_SCALE` | `(0.28125, 0.4375, 0.28125)` per axis, taps 2 px apart, texture coordinates × 1/1.01 | BP §6 |
| `GLINT_FRACTION`, `GLINT_NEAR`, `MOTE_NEAR` | 0.007, 3.3 units, 3 units | BP §5.2 |
| `DOT_MAX_RADIUS` | 1.15 px (sprite kind 0 below it) | BP §5.2 |
| `RESPAWN_OUT_OF_VIEW_LIFE` | 0.3 | BP §5.1 |
| `LIFE_MEAN` | 5.5 s | BP §8 |
| `particleCounts(w, h)` | particles 26,000–110,000 and motes 110–320, linear in canvas area between 390 × 844 and 1920 × 1080, clamped | BP §9 for the ranges; the scaling rule is a starting point |
| `CAMERA_HEIGHT`, `FOV_Y`, `HORIZON_FRAC` | 3.4 units, 50°, horizon at 0.42 of the height; the camera follows the terrain ahead with `FOLLOW_GAIN` 0.55 | not given; tuned |
| `CALM_SPEED`, `MAX_SPEED`, `SPEED_EASE_S` | 0.6 units/s, 4 units/s, 0.6 s | research R28 |
| `VIGNETTE` | darkening at the corners 0.35, inner radius 0.55 | stands in for the blueprint's CSS vignette; tuned |
| `DUST_DENSITY_REF`, `dustShare(w, h, dpr)` | 0.056 particles per CSS pixel (1440 × 900); a canvas denser than that draws only that share of its particles (all of them move), so a small canvas, such as the 320 × 240 catalog picture, keeps the grains as sparse and as bright as a large one | the clamped counts make small canvases up to 6 × denser; tuned |
| The look (dust, glints, fog, lift, motes) | `DUST_SIZE` 0.0085 and `GLINT_SIZE` 0.02 world units (on screen `size·f / z`, at least `DUST_MIN_RADIUS` 0.6 px), `DUST_ALPHA` 0.42, `GLINT_GAIN` 1.3, `FOG_DISTANCE` 30, `FOG_MAX` 0.9, `LIFT_BASE` 0.2, `LIFT_RANGE` 0.9, and the mote constants: see `config.js` | not given; tuned by eye |

- `glslConstants()` emits a `const` declaration (`const int STEPS = 220; const vec4 W_AMP = vec4(…);` and so on) for every constant a shader uses.
- `camera.js`, `reference.js` and `motes.js` import the same numbers.
- The tests depend only on the relations between the numbers, not on the tuned values.

## 5. Uniform data

### `Frame` block

`std140`, 8 × `vec4` = 128 B, binding point 0. It is uploaded in `step()` before pass 4 and in `render()` before pass 1. It extends BP §3.3 with `uAudio`.

| Member | x | y | z | w |
|---|---|---|---|---|
| `uPhase` | phase of wave 0 | wave 1 | wave 2 | wave 3 |
| `uView` | viewport width | viewport height | focal length (px) | horizon row (px) |
| `uCam` | principal point x | camera height | tan(half the field of view) | device-pixel ratio |
| `uAnim` | dust lift (0–1, from the drive) | reduced-motion flag (always 0, research R26) | first useful depth step | step time (1/60 s) |
| `uDelta` | camera travel dX this step | camera travel dZ this step | `SURF` width | `SURF` height |
| `uCanvas` | drawing-buffer width | drawing-buffer height | (unused) | (unused) |
| `uInts` (`uvec4`) | step counter | seed | (unused) | (unused) |
| `uAudio` | burst (0–1) | sparkle (0–1) | swell (1–1.25) | tint (0–1) |

The phases are reduced to [0, 2π) in double precision on the CPU.

`camera.packFrame(...)` writes the block into one `ArrayBuffer` through `Float32Array` and `Uint32Array` views. A jsdom test checks the byte offsets.

### Palette

The palette is the toolkit's palette texture for the chosen palette, `gpu.paletteTexture(ctx.palette(name))`: 256 × 1 RGBA8 with linear filtering, re-seeded after a restore. `common.glsl`'s `palette(t)` samples it at `t + (tint − 0.5)·0.2`, clamped to [0, 1]. Changing the palette swaps the texture, with no recompile.

| Use | Sampled at |
|---|---|
| sky, top | 0.05 |
| sky, at the horizon | 0.55 |
| haze and fog | 0.45 |
| sand in shadow | 0.15 |
| lit sand and crest sheen | 0.70 |
| dust, glints, motes | 0.95 |

## 6. Resources

Sizes are for a 1440 × 900 canvas.

| Resource | Size | Format | Written by → read by |
|---|---|---|---|
| `S` | `sW × 220` (360 × 220), `sW = ceil(width / CELL)` | RGBA8; red and green hold the 16-bit row | pass 1 → pass 2 |
| `OCC` | `sW × 220` | the same encoding | pass 2 → passes 3, 5, 6 |
| `SURF` | `sW × sH` (360 × 225) | RGBA8 with linear filtering; alpha 0 = sky | pass 3 → pass 7 |
| particle state A / B | particles × 20 B: x, z, age, life, seed | 5 × float32, interleaved (transform feedback) | pass 4 reads one and writes the other; pass 5 draws the one just written; they swap every step |
| motes | at most 320 × 24 B: screen x, y, radius, alpha, kind, depth step | 6 × float32 | CPU → pass 6 |
| `SPEC_IN` | 32 × 1 | RGBA8 (red = band level) | CPU upload each step → spectrum pass |
| `SPEC` pair | 32 × 1 | `rgba16f` when `caps.halfFloatTarget`, else `rgba8` | spectrum pass (ping-pong) → pass 5 |
| `LAYER` | width × height | RGBA8, premultiplied, cleared to transparent in each `render()` | passes 5, 6, 7 → pass 8 |
| canvas | width × height | the studio's opaque RGBA8 | pass 8 → the browser |

## 7. Passes

| # | Program | When | Draw | Target, blend | What it does |
|---|---|---|---|---|---|
| 4 | `dunes:update` | `step()` | `POINTS` × particles; `RASTERIZER_DISCARD`; transform feedback into the next state buffer | — | BP §5.1. Each particle moves by `x −= dX`, `z −= dZ`, `age += dt`. An expired particle restarts at age 0 and fades in. One that left the view (too near, too far, or outside the field of view) restarts at 30% of its life. New positions are drawn evenly in inverse depth, with randomness from a PCG hash of (particle index, step counter, seed). |
| S | `dunes:spectrum` | `step()`, after pass 4 | full screen, 32 × 1 | `SPEC.write`, no blend | `env += (target − env)·(1 − exp(−dt/τ))`, with τ = 30 ms while rising and 300 ms while falling. `target` is `SPEC_IN`: the newest voiced frame's 32 bands, or zeros. |
| 1 | `dunes:columns` | `render()` | full screen | `S` | BP §4: `S(c,k) = horizonRow − (height(x_c, z_k) − cameraY)·f / z_k`, where `height` includes `swell`. Rows are encoded with `encodeY`. |
| 2 | `dunes:occlusion` | `render()` | full screen | `OCC` | BP §4: `OCC(c,k) = min over j ≤ k of S(c,j)`, starting from the first useful step |
| 3 | `dunes:surface` | `render()` | full screen | `SURF` | BP §4: for pixel `(c, y)`, `k*` is the first `k` with `OCC(c,k) ≤ y`, found by a 9-probe binary search (OCC never increases with k). With no such step, the pixel is sky (alpha 0). Otherwise the pass recomputes terrain and `light()` at `k*`, then blends in distance fog and the haze colour. |
| — | — | `render()` | clear | `LAYER` ← (0, 0, 0, 0) | |
| 5 | `dunes:particles` | `render()` | `POINTS` × particles, from the state just written | `LAYER`, `"add"` | BP §5.2. Each particle sits on the terrain plus the dust lift (plus `burst` near the camera) and is projected. It is dropped when it is off screen, or more than 1.2 px below `OCC(column, k)`. It is shaded with diffuse light, sheen, fog, a fade envelope and the left-to-right brightness ramp × (1 + `SPEC` at its screen column, 20 Hz on the left to 20 kHz on the right on a log scale), then given a sprite kind. Glints are × (1 + 2·sparkle). The output is premultiplied. |
| 6 | `dunes:motes` | `render()` | `POINTS` × motes | `LAYER`, `"add"` | BP §5.3: the same hide test as pass 5, on the CPU-projected motes |
| 7 | `dunes:composite` | `render()` | full screen | `LAYER`, `"under"` | BP §6: `SURF` is blurred (the 3 × 3 kernel above, taps 2 px apart, coordinates × 1/1.01) and written under the layer: `result = terrain × (1 − particles.a) + particles` |
| 8 | `dunes:present` | `render()` | full screen | canvas, no blend | `final = LAYER.rgb + sky(y)·(1 − LAYER.a)`, then multiplied by `vignette(uv)`, alpha 1. `sky(y)` runs from `palette(0.05)` at the top to `palette(0.55)` at the horizon row, and stays at that colour below it. |

Sprite kinds (BP §5.2), drawn by `sprite.frag.glsl`:

| Kind | Looks like | Used for |
|---|---|---|
| 0 | a single dot spread over the four nearest pixels | distant dust, radius under 1.15 px |
| 1 | an anti-aliased disc | closer dust |
| 2 | a glow: radial gradient with a bright core | glints farther than 3.3 units; motes farther than 3 units |
| 3 | bokeh: a soft disc with a faint rim | glints nearer than 3.3 units; motes nearer than 3 units |

**Cost**:
- `step()` makes 2 draws (pass 4 and the spectrum pass).
- `render()` makes 7 draws and 1 clear.
- The blueprint measured 0.55–1.08 ms of GPU time per frame. The present pass and the spectrum pass add one full-screen pass and 32 texels.

After a direct draw (passes 4, 5 and 6), the renderer follows the state rules in [gpu-toolkit-webgl2.md §5](./gpu-toolkit-webgl2.md#5-rules-for-modules-that-call-gpugl-directly).

## 8. Instance behaviour (`index.js` + `instance.js`)

`create(canvas, config, ctx)`:
1. Calls `openGpu(canvas, { need: ["webgl2"], ctx, onUnrecovered })`. If it returns null, `create()` returns the unsupported instance (§14).
2. Otherwise: `renderer = createDunesRenderer(gpu, config, ctx)`, `controller = createAudioController({ ctx, deps: browserAudioDeps(), createSession: createAudioSession, analysisGpu: gpu })`, `mapping = createDunesMapping()`, `camera = createCamera(config, seed)`, `motes = createMotes(counts, seed)`.

| Method | Behaviour |
|---|---|
| `step()` | 1. `controller.pump()`, then `{ frames } = controller.takeFrames(values)`. These are the due feature frames, or a demonstration frame from `audio/demo.js` when the hidden `demo` value is on and no source is active. Both calls act once per animation frame, so extra steps in the same frame get no frames. 2. `drive = mapping.step(frames)`. 3. `camera.advance(drive, 1/60)`. 4. `motes.step(camera, ctx.rng, 1/60)`. 5. `renderer.step(camera, drive)`: upload the `Frame` block and `SPEC_IN`, then pass 4 and the spectrum pass. |
| `render()` | `controller.pump()`, which does nothing if a step already pumped this frame. Then `renderer.render(camera, motes)`: passes 1–8. Then a readout every 30 renders (`controller.report({ levels })`), then `controller.endFrame()`. No simulation state changes. |
| `update(cfg, changed)` | When `palette` changed: `renderer.setPalette(ctx.palette(name))`, live. Nothing else to update. |
| `reset()` | The camera returns to its seed-determined start. Particle state is cleared, so every particle respawns. Motes are re-seeded from a fresh generator of the seed (not `ctx.rng`, as for the fluid's opening). The mapping is reset. The audio session is untouched. |
| `resize(w, h)` | `S`, `OCC`, `SURF` and `LAYER` get the new size. Particle and mote counts are recomputed, and new state buffers are allocated (respawn). |
| `setQuality()` | Does nothing: there is no Quality choice. |
| `pointer(ev)` | `key` events `m`, `s` and `d` run the action and return `true`. Everything else returns `false`; drags do nothing. |
| `action(id)`, `setPlaying(p)` | Delegated to the controller ([audio-client.md](./audio-client.md#audiocontrollerjs-new-research-r29)). |
| `destroy()` | `controller.destroy()` (stops the session and the analysis), `renderer.destroy()`, `gpu.dispose()`. |
| `handleUnrecovered()` | If the context is not restored within 3 s, `ctx.requestRestart({ forceProcessor: true })`, which gives the unsupported instance, as for the fluid. |

The readout panels come from the controller, as for the fluid: **Microphone** (source, latency, bass, mid, treble, spectra per second) and **Analysis** (engine and counts). With no source, the line under the picture is the fluid's `NO_SOURCE` text.

## 9. Mapping (`mapping.js`, pure; research R28)

```js
const m = createDunesMapping();
const drive = m.step(frames /* FeatureFrame[] due this step, possibly none */);
// → { speed, lift, burst, sparkle, swell, tint, bands: Float32Array(32), voiced }
m.reset();
```

- It reuses `audio/levels.js` for the voice gate (`voiceActive`), the −45 dBFS noise gate with 3 dB of hysteresis, auto-sensitivity, the attack (30 ms) and release, and the 15-step hold. Its behaviour is the same as the fluid's mapping.

| Field | From | Calm value → full value |
|---|---|---|
| `speed` | `power` level | 0.6 → 4 units/s |
| `lift` | `mid` level | 0.05 → 1 |
| `burst` | `voiceOnset` | jumps to 1, then decays with τ = 0.35 s |
| `sparkle` | `treble` level | 0 → 1 |
| `swell` | `bass` level | 1 → 1.25 |
| `tint` | `centroidPosition(centroid)`, as for the fluid | the last value is held while quiet |
| `bands` | the newest voiced frame's `spectrum` | zeros while not voiced |

- When it is quiet, every level target is 0. The fields fall to their calm values with a release of about 1 s, and `burst` decays.
- **Tests** (`__tests__/studio/audioDunes/mapping.test.js`):
  - With no frames, the drive is calm.
  - A voiced onset frame sets `burst` to 1, and `burst` is under 0.01 after 2 s of silence.
  - Frames that are not voice (`voiceActive: false`), however loud, keep the drive calm.
  - `speed`, `lift`, `sparkle` and `swell` increase with their levels and stay within their ranges.
  - `bands` is zeros when not voiced.
  - After 3 s of silence, every field is within 1% of its calm value (SC-015).
  - The same frames give the same drive.

## 10. `camera.js` (pure)

- **State**: world position `(x, z)` as doubles, `speed` (eased toward `drive.speed` with time constant `SPEED_EASE_S`), and wave time `t`. The flight runs along +z.
- **`advance(drive, dt)`**: moves the camera by `speed·dt` and records `(dX, dZ)` for `uDelta`.
- **Phases** (BP §7, FR-044): `phase_i = (2π/W_LEN_i)·(dir_i · (x, z)) + W_SPEED_i·t`, reduced to [0, 2π) in double precision every step. The shaders add only small camera-relative offsets to it.
- **`firstUsefulStep()`**: the first `k` at which the highest possible terrain (`Σ W_AMP × swell`) can project above the bottom edge, for `uAnim.z`.
- **`packFrame(...)`**: the 128-byte `Frame` block of §5.
- **Tests**:
  - After the equivalent of 10 hours of flight at full speed (the position set directly), every phase is in [0, 2π) and `sin(phase)` agrees with `sin` of the unreduced double argument within 1e-9.
  - `speed` approaches its target with the right time constant.
  - The `packFrame` offsets match §5.
  - `firstUsefulStep` against a brute-force check.

## 11. `motes.js` (pure)

About 200 grains (110–320, by area) float above the dunes (BP §5.3).
- Each mote has a camera-relative position, a drift velocity and a bobbing phase. Respawns take their randomness from the `rng` passed in (`ctx.rng`, or a fresh generator of the seed after `reset()`).
- `project(camera)` writes, for each mote: screen x and y, radius, alpha, kind (2 farther than 3 units, 3 nearer), and depth step k. That is 24 bytes per mote, uploaded in `render()`.
- **Tests**: the same seed gives the same sequence, the count follows `particleCounts`, and kinds follow distance.

## 12. `reference.js` (the CPU reference for passes 1–3)

```js
columnRows(config, frame, c)   // → Float64Array(STEPS): S(c, k)
horizon(rows)                  // → running minimum (OCC)
surfaceStep(horizonRows, y)    // → k* by the 9-probe binary search, or −1 for sky
surfaceStepLinear(horizonRows, y)
encodeRow(px) / decodeRow(r, g)// the 16-bit fixed point of BP §7
```

It plays the part of the blueprint's CPU version (`public/particle-dunes.html`, BP §8) for passes 1–3.

**Tests**:
- `surfaceStep` equals `surfaceStepLinear` for every row of random columns.
- `horizon` never increases.
- `encodeRow` and `decodeRow` round-trip within 0.0625 px over −1024…7168.

## 13. Debug readers (not in production builds)

`inst.__debug = { gpu, renderer: { readColumns(), readHorizon(), readSurface(), readFrame(), readParticles(), readLayer() }, camera, mapping, controller }`. These are the blueprint's `renderer.debug` readers (BP §9), plus `readLayer()`. The GPU tests use them.

- `readColumns()` and `readHorizon()` return decoded rows in pixels, as `Float32Array(sW × STEPS)`.
- `readParticles()` returns two things for each particle:
  - its state `{ x, z, age, life, seed }`, from the current state buffer;
  - `{ screenX, screenY, depthStep, drawn }`, captured by running `particles.draw.vert` once more as a transform feedback program that records the varying `vDebug`. It is the same shader code, so the capture shows exactly what the draw pass decided.

## 14. Unsupported instance (no WebGL 2, `?gpu=off`, jsdom)

- It draws a still vertical gradient of the chosen palette's sky colours, `palette(0.05)` to `palette(0.55)`, with the 2D canvas.
- It shows `ctx.showMessage({ text: "The dunes need WebGL 2, which this browser or device doesn't offer. The other visualizations still work.", backdrop: "soft" })`. The soft backdrop puts a panel behind the text only, so the still sky stays visible around it (FR-044); the default message covers the canvas.
- It has `unsupported: true`, which hides the action bar, so no audio can be captured. Its methods do nothing. `destroy()` clears the message.

## 15. Tests

**jsdom** (`__tests__/studio/audioDunes/`):
- `mapping.test.js` (§9), `camera.test.js` (§10), `motes.test.js` (§11) and `reference.test.js` (§12).
- `config.test.js`: `glslConstants()` declares every constant the shaders use, with the values of `config.js`; `particleCounts` stays within 26,000–110,000 and 110–320 and grows with area.
- `instance.test.js`, with a fake renderer and a fake controller:
  - actions are delegated;
  - frames are taken once per animation frame;
  - the demo runs only with `demo` on and no source;
  - `reset` leaves the session alone;
  - `update` with a new palette calls `setPalette` without restarting;
  - `destroy` stops the session;
  - the unsupported instance shows its message and has no actions.
- `studio.test.jsx`, `openGraph.test.js` (26 cards; section order) and `sweep.contract.test.js` (exemption).

**GPU suite** (`__tests__/gpu/audioDunes.gpu.test.js`, 320 × 240, seed 1, demo drive):
1. `readColumns()` and `readHorizon()` match `reference.js` within 0.25 px for columns 0, 20, 40 and 79, at steps 0 and 120.
2. `readSurface()`: whether each texel is sky or terrain agrees with `reference.surfaceStep` on every texel of those columns, allowing one texel at the boundary.
3. No particle that `readParticles()` reports as drawn lies more than 1.2 px below `readHorizon()` at its column and depth step (`screenY ≤ OCC(column, depthStep) + 1.2`). At least one particle is reported hidden, so the test really exercises the occlusion.
4. After 600 steps at full drive (all levels 1, an onset every 30 steps), the particle state contains no NaN and no infinity.
5. The total alpha of `LAYER` rises by more than × 2 within 6 steps after an onset, compared with calm. It is back within 20% of calm 2 s after the voice stops.
6. The canvas is opaque. The mean brightness of the corners is lower than the centre's by about the vignette. The top row has the palette's sky colour within 3/255.
7. After `loseContext()` and `restoreContext()`, `render()` draws again (the canvas is not all black) and `gl.getError()` is `NO_ERROR`.
8. After `step()` and `render()`, a plain toolkit `draw()` in the same context still gives the expected pixels (state rules).
