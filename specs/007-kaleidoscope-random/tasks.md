---
description: "Tasks for Kaleidoscope, Random, the steady, dark dunes, a more sensitive Kaleidoscope, sand that moves by range of sound, a sliding settings panel on phones, and the Kaleidoscope's presets in turn"
---

# Tasks: Kaleidoscope and Random for Sync Audio Visual

**Input**: Design documents from `specs/007-kaleidoscope-random/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/)

**Tests**: Included for Stories 4 to 10. Existing tests assert the old dunes behaviour and must change with it, and SC-004 needs a new one.

**Organization**: Phases 1 to 5 (T001–T012) are Kaleidoscope and Random, already built. Phases 6 to 9 (T013–T036) are the dunes, also built. Phases 10 and 11 (T037–T048) made the Kaleidoscope more sensitive. Phases 12 to 14 (T049–T068): each range of sound moves its own sand. Phases 15 and 16 (T069–T081) put Presets and Settings in a sliding panel on phones; they do not depend on Phases 12 to 14. Phases 17 to 19 (T082–T103) give Kaleidoscope custom the preset "All in turn" and more sensitivity; they are the only ones not built yet.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story in spec.md

**Paths**: `DUNES` = `web-client/src/studio/visualizations/audioDunes`, `TESTS` = `web-client/src/__tests__`, `KAL` = `web-client/src/studio/visualizations/kaleidoscope`, `COMP` = `web-client/src/studio/components`.

## Phase 1: Setup

- [x] T001 Measure the video's cycle, mirrors and colours in `specs/007-kaleidoscope-random/research.md` (R1)

## Phase 2: Foundational

- [x] T002 Prototype the shader against frames of the video, kept as `web-client/src/studio/visualizations/kaleidoscope/shaders/kaleidoscope.frag.glsl`

## Phase 3: User Story 1 - Kaleidoscope

- [x] T003 [US1] Add the `ember` palette in `web-client/src/studio/core/palettes.js`
- [x] T004 [US1] Write the looks, mapping, renderer and instance in `web-client/src/studio/visualizations/kaleidoscope/`
- [x] T005 [US1] Add the module in `web-client/src/studio/visualizations/kaleidoscope/index.js` and hide the empty Settings panel in `web-client/src/studio/components/KnobPanel.jsx`

## Phase 4: User Story 2 - Kaleidoscope custom

- [x] T006 [US2] Add knobs, presets and Quality in `web-client/src/studio/visualizations/kaleidoscope/custom.js`

## Phase 5: User Story 3 - Random

- [x] T007 [US3] Use a shared controller (`ctx.audio`) in `web-client/src/studio/visualizations/audioFluid/index.js` and `DUNES/index.js`
- [x] T008 [US3] Write the host and its list in `web-client/src/studio/visualizations/random/`
- [x] T009 [US3] Add the catalog entries in `web-client/src/studio/catalog.js` and their pictures in `web-client/public/thumbs/`
- [x] T010 [US3] Add unit and GPU tests in `TESTS/studio/kaleidoscope/`, `TESTS/studio/random/` and `TESTS/gpu/kaleidoscope.gpu.test.js`
- [ ] T011 [US1] The user judges the likeness (SC-001); tune `web-client/src/studio/visualizations/kaleidoscope/looks.js` if needed
- [ ] T012 [US3] Speak into a real microphone with the server running, and check Safari on an iPhone, following `specs/007-kaleidoscope-random/quickstart.md` (4 to 6)

---

## Phase 6: Foundational for the dunes

**Why the dunes bounce and flash today** (every task below removes one of these):

| Cause | Where | Fixed by |
|---|---|---|
| Bass scales the wave heights by up to 1.25 (`swell`) | `mapping.js`, `camera.js`, `common.glsl` | T017–T020 |
| The camera's height follows the sand ahead (`FOLLOW_*`), so the view bobs even in silence | `camera.js` | T018 |
| The voice speeds the flight up from 0.6 to 4 units/s | `mapping.js`, `camera.js` | T017, T018 |
| The four waves drift (`W_SPEED`), so the dunes change shape | `config.js` | T016 |
| The voice's brightness shifts every colour (`tint`) | `mapping.js`, `common.glsl` | T025, T026 |
| Vivid palettes are offered, and Dusk ends in pale sand | `palettes.js`, `index.js` | T027–T029 |

- [x] T013 Record the new rules in `specs/006-sync-audio-visual/spec.md`: under Story 8, FR-042 and FR-043, add dated notes that FR-011 to FR-014 of `specs/007-kaleidoscope-random/spec.md` replace the flight speed, swell, palette shift and palette list. Do not delete the old text.

## Phase 7: User Story 4 - A steady landscape with dust that reacts (Priority: P1) 🎯 MVP

**Goal**: the landscape is a steady background; only the dust follows the voice.

**Independent test**: same seed, silent and loud: identical terrain bytes, different dust.

### Tests (write first; they must fail)

- [x] T014 [P] [US4] In `TESTS/gpu/audioDunes.gpu.test.js`, add the SC-004 test: two instances from `start({ stub: true })`, one given `loud({ voiceOnset: i % 30 === 0 })` each frame and one given none. At steps 1, 30, 120 and 300, `dbg.renderer.readSurface().data` and `dbg.renderer.readColumns()` are equal, while `layerAlpha` of the loud one is more than 1.5 times the calm one's at step 120.
- [x] T015 [P] [US4] In `TESTS/studio/audioDunes/camera.test.js`, replace the speed-easing, fast-flight and swell cases with: `advance()` always moves `LANDSCAPE_SPEED * DT`; `height` is `CAMERA_HEIGHT` after 10,000 steps; `heightAt` of a fixed world point never changes; `CAMERA_HEIGHT` is greater than the sum of `W_AMP`; `firstUsefulStep(view)` matches the brute-force check without a swell.

### Implementation

- [x] T016 [US4] In `DUNES/config.js`: replace `CALM_SPEED`, `MAX_SPEED` and `SPEED_EASE_S` with `LANDSCAPE_SPEED = 0.6`; remove `W_SPEED` and the wave time with their uses, so the dunes keep their shape; remove `FOLLOW_GAIN`, `FOLLOW_AHEAD` and `FOLLOW_EASE_S`; keep `CAMERA_HEIGHT = 3.4`, which clears the highest sand (2.39).
- [x] T017 [US4] In `DUNES/mapping.js`: drop `speed` and `swell` from the drive and from `CALM`; make the dust lift follow low sounds too: `lift = LIFT_CALM + (1 - LIFT_CALM) * Math.max(lv.mid, 0.7 * lv.bass)`. Keep `burst`, `sparkle`, `bands` and `voiced`.
- [x] T018 [US4] In `DUNES/camera.js`: `advance(dt)` moves `z` by `LANDSCAPE_SPEED * dt` and takes nothing from the drive; `height` returns `CAMERA_HEIGHT`; remove `speed`, `swell`, `follow` and `followTarget` from the state, `snapshot()` and `restore()`; `heightAt` and `firstUsefulStep(view)` lose the swell; `CALM_DRIVE` loses `speed` and `swell`; write 0 in `uAudio.z`.
- [x] T019 [US4] In `DUNES/shaders/common.glsl`: `terrain()` uses `W_AMP` directly, not `W_AMP * uAudio.z`; mark `uAudio.z` as unused in the Frame comment.
- [x] T020 [P] [US4] In `DUNES/reference.js`: `columnRows()` drops the swell from the height sum, so the CPU reference still matches the shaders.
- [x] T021 [US4] In `DUNES/instance.js`: call `camera.advance(C.DT)` and update the header comment. The dust passes (`DUNES/renderer.js`, `particles.*.glsl`) stay as they are.
- [x] T022 [US4] Update the remaining old expectations (`speed`, `swell`, `MAX_SPEED`, `CALM_SPEED`) in `TESTS/studio/audioDunes/mapping.test.js`, `instance.test.js`, `motes.test.js`, `reference.test.js` and `config.test.js`; in `mapping.test.js`, assert that bass alone raises `lift`.

**Checkpoint**: T014 and T015 pass. The dunes glide evenly and only the dust moves with sound.

## Phase 8: User Story 5 - Always dark dunes (Priority: P2)

**Goal**: dark sand and sky with every palette, and no colour changes from the voice.

**Independent test**: every offered palette, silent and loud: no sky or terrain pixel over a luma of 70.

### Tests (write first; they must fail)

- [x] T023 [P] [US5] In `TESTS/gpu/audioDunes.gpu.test.js`, add the FR-014 test: for each option of the dunes' palette knob, silent and loud, every opaque texel of `readSurface()` has `0.299r + 0.587g + 0.114b <= 70`, and so does the palette at every sky position from `PAL_SKY_TOP` to `PAL_SKY_HORIZON`. Remove the tint from test 6's expected sky colour.
- [x] T024 [P] [US5] In `TESTS/studio/audioDunes/config.test.js`, test each option of `DARK_DUNE_OPTIONS` with `paletteLut()`: luma at most 70 at every position up to `PAL_LIT`, after the sheen (`* (1 + SHEEN_GAIN)`); and at least 90 at `PAL_DUST`, so the dust stays visible.

### Implementation

- [x] T025 [US5] In `DUNES/mapping.js` and `DUNES/camera.js`: remove `tint` from the drive, `CALM_DRIVE` and `uAudio.w` (write 0), and remove `TINT_EASE_S` and the `centroidPosition` import.
- [x] T026 [US5] In `DUNES/shaders/common.glsl`, `palette(t)` samples `t` with no shift; remove `TINT_SHIFT` from `DUNES/config.js` and its `GLSL_CONSTANTS`.
- [x] T027 [US5] In `web-client/src/studio/core/palettes.js`: darken the stops of `dusk` (same id, so old links still open): near-black navy to deep slate for the first 70 %, ending in muted, unsaturated sand for the dust only. Add three palettes built the same way: `midnight` (blue-black), `charcoal` (neutral) and `umber` (dark brown).
- [x] T028 [US5] In `web-client/src/studio/core/palettes.js`, export `DARK_DUNE_OPTIONS` (Dusk, Midnight, Charcoal, Umber) in place of `DUSK_OPTION`, and update its uses, which are `DUNES/index.js` and `TESTS/studio/audioDunes/instance.test.js`.
- [x] T029 [US5] In `DUNES/index.js`, offer only `DARK_DUNE_OPTIONS`, with `dusk` still the default. Leave the fluid's and the kaleidoscope's palettes alone.
- [x] T030 [US5] In `DUNES/config.js`, tune `SHEEN_GAIN`, `PAL_LIT`, `PAL_HAZE` and `PAL_SKY_HORIZON` until T023 and T024 pass and the ridges still stand apart from the sky.
- [x] T031 [US5] Update the tint and palette expectations in `TESTS/studio/audioDunes/mapping.test.js`, `instance.test.js` and `camera.test.js`; test that a config with `palette: "cyberpunk"` validates to `dusk` and is reported as replaced.

**Checkpoint**: T023 and T024 pass with all four palettes.

## Phase 9: Polish

- [x] T032 [P] Rewrite the visitor texts that promise flight and colour changes: `howItWorks` in `DUNES/index.js`, the `audio-dunes` summary in `web-client/src/studio/catalog.js`, and the dunes sentence in `README.md`. Keep the wording about the server and FFTW that `instance.test.js` checks.
- [x] T033 [P] Update the drive, camera, palette and Frame sections of `specs/006-sync-audio-visual/contracts/audio-dunes-module.md`, with a dated note.
- [x] T034 Regenerate `web-client/public/thumbs/audio-dunes.webp` and `audio-random.webp` on `/studio/__thumbnails` (`npm run dev`), each at most 30 KB.
- [x] T035 Run `npm test`, `npm run test:gpu` and `npm run build` in `web-client/` on Node 24, and report any failure with its output.
- [x] T036 Look at `/studio/audio-dunes` in a real browser, silent and with the demonstration drive, and give the user before and after pictures for SC-005.

---

## Phase 10: User Story 6 - A kaleidoscope that clearly follows the voice (Priority: P1) 🎯 MVP

**Goal**: normal speech moves the picture at least twice as much, sooner, and soft speech counts too.

**Independent test**: the same voice frames in the old and the new version, compared with the silent picture.

**Why it feels weak today**:

| Cause | Where | Fixed by |
|---|---|---|
| Small effects: 10 % swell, 10 % brightness, 0.22 for sparks, 0.9 rad of shift | `kaleidoscope.frag.glsl`, `instance.js` | T041, T042 |
| A second smoothing of 0.12 s on top of the levels' own | `mapping.js` | T040 |
| Middling levels count in proportion, so ordinary speech stays small | `mapping.js` | T040 |
| Anything under −45 dBFS is ignored | `mapping.js` (the default of `audio/levels.js`) | T040 |

### Tests (T037 first; T038 and T039 must fail before the change)

- [x] T037 [US6] Before any change, measure today's response with the harness of `TESTS/gpu/kaleidoscope.gpu.test.js`: `imageDiff` between a silent and a spoken `kaleidoscope` after 40 steps, for frames with every level at 1 and at 0.6 following a second at 0.9. Record both numbers under R3 in `specs/007-kaleidoscope-random/research.md`.
- [x] T038 [P] [US6] In `TESTS/studio/kaleidoscope/kaleidoscope.test.js`, add: from rest, a loud voice brings each value to 60 % of its settled value within 6 steps; a voice at −48 dBFS (every level 0.2 on the fixed scale) gives values above 0; frames with `voiceActive: false` still give exactly 0 at any level; with strengths of 3, `swell`, `shift` and `sparkle` never exceed `MAX_VOICE`.
- [x] T039 [P] [US6] In `TESTS/gpu/kaleidoscope.gpu.test.js`, replace "a voice changes it slightly" with: at both levels of T037, the difference is at least twice the recorded number; and with `kaleidoscope-custom` at strengths of 3, the mean brightness is at most 1.3 times the silent picture's with `sparks: 0` and `treble: 0`.

### Implementation

- [x] T040 [US6] In `KAL/mapping.js`: lower `EASE_S` from 0.12 to 0.04; pass `{ noiseGate: -52, smoothing: 0.3 }` to `levels.step()`; raise each level to the power 0.65 before its strength, so middling levels count for more and 0 stays 0; cap each value at an exported `MAX_VOICE = 3`. Leave `web-client/src/studio/audio/levels.js` alone: the fluid and the dunes share it.
- [x] T041 [US6] In `KAL/shaders/kaleidoscope.frag.glsl`: swell factor `0.10 * uVoice.x` → `min(0.42 * uVoice.x, 0.75)` (under 1, so the pattern cannot fold over itself); sparks `0.22 * uVoice.z` → `min(0.5 * uVoice.z, 0.8)`; brightness `0.10 * uVoice.y` → `min(0.18 * uVoice.y, 0.3)`.
- [x] T042 [US6] In `KAL/instance.js`, raise the shift from `voice.shift * 0.9` to `voice.shift * 3`.
- [x] T043 [US6] In `KAL/custom.js`, keep the three Voice settings at 0 to 3 with a default of 1, so custom still opens as the same picture and old links still open (they react more strongly). Check that the "Loud voice" preset still differs visibly from strength 1; if the caps hide it, tune the numbers of T041.

**Checkpoint**: T038 and T039 pass, as does "Kaleidoscope custom opens as exactly the same picture".

## Phase 11: Polish for Story 6

- [x] T044 [P] Remove "slightly" and "gently" where they describe the voice: `KAL/index.js` (comment and `howItWorks`), the comment in `KAL/mapping.js`, the `kaleidoscope` summary in `web-client/src/studio/catalog.js`, `README.md`, and step 4 of `specs/007-kaleidoscope-random/quickstart.md`.
- [x] T045 [P] Update §4 of `specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md` with the gate, the curve, the easing and the caps, and the decision under R3 in `specs/007-kaleidoscope-random/research.md`.
- [x] T046 Run `npm test`, `npm run test:gpu` and `npm run build` in `web-client/` on Node 24, and report any failure with its output. The catalog pictures are drawn in silence, so they stay as they are.
- [x] T047 Open `/studio/kaleidoscope` in a real browser with generated voice frames, check 60 fps, and give the user silent, old and new pictures of the same moment.
- [ ] T048 The user speaks into a real microphone with the server running (SC-006); tune `KAL/mapping.js` and `KAL/shaders/kaleidoscope.frag.glsl` if needed.

## Phase 12: Foundational for Story 7

**Why all the sand bounces together today**:

| Cause | Where | Fixed by |
|---|---|---|
| One `lift` (the larger of middle and bass) raises every grain | `mapping.js`, `common.glsl` | T056, T058 |
| Every syllable's `burst` raises all the near grains at once | `mapping.js`, `common.glsl` | T056, T058 |
| A grain's seed sets only its height, never its moment, so all rise and fall in step | `common.glsl` | T058 |

**The new rule**. A grain's height above the sand is its resting height plus one hop:

- **Resting height**: `0.05 * (LIFT_BASE + LIFT_RANGE * seed)`, the calm lift of today, so the silent picture does not change.
- **Distance** `z`: near up to 8, middle 8 to 16, far beyond 16, each changing over smoothly across `GROUP_BLEND = 2` units. This follows the size on screen: at 1920 × 1080 grains are drawn as discs up to about z = 8.5 and are at their smallest from about z = 16.
- **Who moves**: near grains only if a random number from their seed is under `BASS_SHARE`; every middle and every far grain (`MID_SHARE` and `TREBLE_SHARE` are 1, and can be lowered).
- **Hop**: `level * height * (0.4 + 0.6 * r) * 4 * p * (1 - p)` with `p = fract(rate * age + r')`. `r` and `r'` come from the seed and `age` is the grain's own, so the grains do not move in step and no clock is needed.

> **Changed while building (T049's measurements).** The near sand in view swings between 0 and 42,000 grains as dunes pass, so choosing bass grains by distance would have moved anything from none to 1,100. Instead every 110th grain is a bass grain (`BASS_EVERY`), placed in the closest sand in view when it restarts, and 2.4 times as big. The middle group starts at 6 units, not 8. Final hop heights are 1.1, 0.5 and 0.6, and grains brighten while their sound plays (`HOP_GLOW`). T053 to T055, T057, T058, T060 and T061 were built to this rule; the silent landscape is byte-identical to before, but the dust is not, because of the bigger bass grains.

| Group | Level | Hop height (units) | Hops per second |
|---|---|---|---|
| near | bass | 0.9 | 1.6 |
| middle | mid | 0.5 | 2.4 |
| far | treble | 0.35 | 3.5 |

- [x] T049 Before any change, record today's numbers in a new section R7 of `specs/007-kaleidoscope-random/research.md`, measured at 1920 × 1080 (110,000 grains) with a temporary test in `TESTS/gpu/`, using `readParticles()` after 120, 300 and 600 steps: how many grains have z < 8, 8 to 16 and > 16, how many of each are drawn, and how many are raised by a loud voice. Save `readColumns()`, `readSurface()` and the layer's pixels of a silent 320 × 240 run at step 120, for T055. Delete the temporary test afterwards.
- [x] T050 [P] Add the decision to R7 of `specs/007-kaleidoscope-random/research.md`: grouping by distance rather than by a stored size (size on screen comes only from distance, and it needs no new particle data); the seed and age for the timing; the removal of `burst`.
- [x] T051 [P] Add dated notes to `specs/006-sync-audio-visual/spec.md` (Story 8 and FR-043) that FR-016 to FR-018 of `specs/007-kaleidoscope-random/spec.md` replace the dust lift and the puff per syllable. Do not delete the old text.

## Phase 13: User Story 7 - Each range of sound moves its own sand (Priority: P1) 🎯 MVP

**Goal**: bass bounces about 1,000 near grains, middle sounds move the middle distance, treble the far sand, each grain in its own time.

**Independent test**: same seed, one range of sound at a time, compared grain by grain with a silent run.

### Tests (write first; T052 to T054 must fail)

- [x] T052 [P] [US7] In `TESTS/studio/audioDunes/mapping.test.js`, replace the `lift` and `burst` cases: the drive is `{ bass, mid, treble, bands, voiced }`; a voice with only one range raises only that field; each rises with its level, stays in 0 to 1 and is over 0.5 within 6 steps of a loud start; frames that are not voice, however loud, give exactly 0; all are under 0.01 after 3 s of silence.
- [x] T053 [P] [US7] In `TESTS/studio/audioDunes/reference.test.js`, test the new `grainHop(z, seed, age, levels)` over 20,000 random grains: bass alone never moves a grain beyond z = 9, middle alone none outside 7 to 17, treble alone none under 15; every level at 0 gives exactly 0; the share of near grains that bass can move is `BASS_SHARE` within 10 %; at one moment, between 35 % and 65 % of the moving grains of each group are rising; moving a grain from z = 6 to 20 in steps of 0.01 never changes its hop by more than 0.02 at once.
- [x] T054 [P] [US7] In `TESTS/gpu/audioDunes.gpu.test.js`, add test 11 with four instances of one seed (silent, only bass, only middle, only treble; give the voice frames one range each). After 120 steps the four particle states are byte-identical (sound no longer decides where a grain restarts), and comparing `screenY` with the silent run: each range moves only grains at its own distance, and at least 90 % of the moved grains agree with `grainHop` within 1 px. At 1920 × 1080, the grains that bass can move number 800 to 1,200 of 110,000 at steps 120, 300 and 600.
- [x] T055 [US7] In `TESTS/gpu/audioDunes.gpu.test.js`, change what depended on the old lift: test 5 becomes "within 6 steps of a loud start at least 30 % of the grains that can move are off their resting height, and 2 s after the voice stops the layer is within 5 % of the same scene calm"; test 9 keeps the identical terrain and asserts that `readParticles()` differs in `screenY`, in place of the alpha ratio of 1.5. Compare one silent run with the pixels saved in T049: identical.

### Implementation

- [x] T056 [US7] In `DUNES/mapping.js`: the drive becomes `{ bass: lv.bass, mid: lv.mid, treble: lv.treble, bands, voiced }` and `CALM` is 0 for all three. Remove `lift`, `burst`, `sparkle`, `BURST_DECAY_S`, `LIFT_CALM` and `LIFT_BASS`. Leave `web-client/src/studio/audio/levels.js` alone: the fluid and the Kaleidoscope share it.
- [x] T057 [US7] In `DUNES/config.js`: add `REST_LIFT = 0.05`, `NEAR_END = 8`, `MID_END = 16`, `GROUP_BLEND = 2`, `BASS_GRAINS = 1000`, `BASS_SHARE`, `MID_SHARE = 1`, `TREBLE_SHARE = 1`, and `HOP_HEIGHT = [0.9, 0.5, 0.35]` and `HOP_RATE = [1.6, 2.4, 3.5]` as vectors, all in `GLSL_CONSTANTS`. Set `BASS_SHARE` to `BASS_GRAINS` divided by the number of near grains measured in T049. Remove `BURST_HEIGHT` and `BURST_DEPTH`.
- [x] T058 [US7] In `DUNES/shaders/common.glsl`: replace `grainHeight(sand, z, seed)` with `restHeight(sand, seed)` and `grainHop(z, seed, age)`, following the rule above, with the levels from `uAudio.xyz` (bass, mid, treble). Take the random numbers from `rand01(floatBitsToUint(seed), 0u, n)` with n = 2, 3 and 4 (n = 1 already picks the glints). Update the `Frame` comments; `uAnim.x` is now unused. Move `pcg` and `rand01` above their first use.
- [x] T059 [US7] In `DUNES/camera.js`: `CALM_DRIVE` matches the new drive, `uAudio` is `[drive.bass, drive.mid, drive.treble, 0]` and `uAnim.x` is 0. Update the `packFrame` case in `TESTS/studio/audioDunes/camera.test.js`.
- [x] T060 [US7] In `DUNES/shaders/particles.update.vert.glsl`, decide "too near" from `restHeight` alone, so sound never makes a grain restart. In `DUNES/shaders/particles.draw.vert.glsl`, draw at `restHeight + grainHop(z, r, age)` and let the glints sparkle with `uAudio.z`. Update both header comments.
- [x] T061 [US7] In `DUNES/reference.js`, add `grainHop(z, seed, age, levels)` with the same `pcg` in 32-bit integer arithmetic (`Math.imul`, `>>> 0`, and the bits of the seed as a 32-bit float), so the tests can predict the shader.
- [x] T062 [US7] Update the remaining old expectations (`lift`, `burst`, `sparkle`) in `TESTS/studio/audioDunes/instance.test.js` and `config.test.js`, and check with a search that no use is left in `web-client/src`.
- [x] T063 [US7] Tune `HOP_HEIGHT`, `HOP_RATE` and the group limits in `DUNES/config.js` by eye at 1920 × 1080 and at phone size (390 × 844): the three groups must be tellable apart, and the far sand must shimmer rather than rise as a cloud. If it does rise as a cloud, lower `TREBLE_SHARE` or `MID_SHARE`. Keep T053 to T055 passing.

**Checkpoint**: T052 to T055 pass. Each range of sound moves its own sand, and the landscape is still identical, loud or silent.

## Phase 14: Polish for Story 7

- [x] T064 [P] Rewrite the texts that promise one cloud of dust and a puff per syllable: `howItWorks` in `DUNES/index.js`, the `audio-dunes` summary in `web-client/src/studio/catalog.js`, and the dunes sentence in `README.md` if it says so. Keep the wording about the server and FFTW that `instance.test.js` checks.
- [x] T065 [P] Update the drive, `Frame`, passes 4 and 5, constants, reference and tests in `specs/006-sync-audio-visual/contracts/audio-dunes-module.md` (§4, §5, §7, §9, §12, §15), with a dated note, and add a dunes step to `specs/007-kaleidoscope-random/quickstart.md`.
- [x] T066 Regenerate `web-client/public/thumbs/audio-dunes.webp` and `audio-random.webp` on `/studio/__thumbnails` (`npm run dev`), each at most 30 KB.
- [x] T067 Run `npm test`, `npm run test:gpu` and `npm run build` in `web-client/` on Node 24 and report any failure with its output. Then open `/studio/audio-dunes` in a real browser with generated voice frames, check 60 fps, and give the user pictures of the same moment: silent, bass, middle and treble.
- [ ] T068 The user speaks into a real microphone with the server running (SC-007); tune `DUNES/config.js` if needed. A voice has little below 250 Hz apart from its pitch, so check with a low and a high voice that the bass grains answer.

## Phase 15: User Story 8 - Presets and settings slide up on a phone (Priority: P1) 🎯 MVP

**Goal**: on screens up to 720 px wide, Presets and Settings slide up from the bottom over the page, with the picture still in view, and the share buttons are at least 65.5 px high.

**Independent test**: at 390 × 844 the panel opens, changes the picture and closes; at 1280 × 800 the page is as before.

**Design**: `PresetMenu` and `KnobPanel` stay where they are in the page, inside one new wrapper. CSS decides what the wrapper is: `display: contents` on wide screens (so nothing moves there) and a fixed bottom panel at `max-width: 720px`. The controls exist once, so their values and focus survive a rotation. No `matchMedia` is needed. "How it works" stays on the page.

### Tests (write first; they must fail)

- [x] T069 [P] [US8] In a new `TESTS/studio/settingsSheet.test.jsx` (jsdom, with the setup of `TESTS/studio/viewerContract.test.jsx`): the button "Presets and settings" has `aria-expanded="false"` and `aria-controls` naming the panel; clicking it opens the panel and moves focus to its Close button; Close, and Escape inside the panel, close it and return focus to the button; dragging the top bar down by 100 px closes it and by 30 px does not; changing a setting or choosing a preset leaves it open; another visualization starts with it closed; `kaleidoscope` and `audio-random` have no button and no panel; the unsupported picture has none either.
- [x] T070 [P] [US8] In a new `TESTS/gpu/settingsSheet.gpu.test.js` (real Chromium, since jsdom applies no layout), import `web-client/src/studio/studio.css`, render the viewer's markup and set the size with `page.viewport`. At 390 × 844 and 360 × 640: the closed panel is `visibility: hidden` and Tab never enters it; the open panel's bottom is the bottom of the screen, its height is at most 60 % of the screen, its content scrolls inside it, and the page has no sideways scrolling; every `.share .tool-btn`, "Stop recording · 0:12" included, is at least 65.5 px high and no label is cut off. At 721 and 1280 px: the button and the panel's top bar are `display: none`, and Presets and Settings have the same position and size as without the wrapper. If the GPU project cannot compile `.jsx`, add the React plugin of `web-client/vite.config.js` to `web-client/vitest.gpu.config.js`.

### Implementation

- [x] T071 [US8] In `COMP/KnobPanel.jsx`, export `hasVisibleKnobs(module, values)`, using the existing `visibleGroups`, and use it for the panel's own "nothing to set" check, so the viewer and the panel cannot disagree.
- [x] T072 [US8] Create `COMP/SettingsSheet.jsx`: props `open`, `onClose`, `id`, `children`. It renders `<div className="settings-sheet" data-open={open}>` with a top bar (a grab handle, the title "Presets and settings" and a Close button) and a scrolling body with the children. It is not modal, so the picture stays usable: `role="region"` with `aria-labelledby` and no backdrop. Escape inside it calls `onClose` and stops there. Dragging the top bar follows the finger with pointer events and `setPointerCapture`; let go more than 80 px down closes it, less springs back; `pointercancel` springs back.
- [x] T073 [US8] In `COMP/Viewer.jsx`: add `const [sheetOpen, setSheetOpen] = useState(false)`; wrap `PresetMenu` and `KnobPanel` in `SettingsSheet`; show it only when there are presets, visible knobs or a seed. Close it when `entry.id` changes and when entering full screen. Keep `onClose` stable with `useCallback`, so `PresetMenu` and `KnobPanel` do not redraw when the panel opens (`TESTS/studio/render/` checks redraws).
- [x] T074 [US8] In `COMP/Viewer.jsx`, add the button `className="btn sheet-btn"` with the `settings` icon and the text "Presets and settings" directly after the control bar in `.viewer-stage`, with `aria-expanded` and `aria-controls`. On opening, scroll `.canvas-wrap` to the top of the screen if it is not fully visible above the panel (`behavior: "auto"` with reduced motion), then focus Close with `preventScroll`.
- [x] T075 [US8] In `web-client/src/studio/studio.css`, outside the media queries: `.settings-sheet` and its body are `display: contents`; `.sheet-head` and `.sheet-btn` are `display: none`. In the `max-width: 720px` block: `.settings-sheet` is fixed to the left, right and bottom, `max-height: 60vh` then `60dvh`, a column with the body scrolling (`overscroll-behavior: contain`), the panel's own surface, border and rounded top corners in the existing colour variables, `padding-bottom: env(safe-area-inset-bottom)`, and a z-index above the picture's buttons; closed is `transform: translateY(100%)` with `visibility: hidden`, delayed until the slide ends; open slides in over 0.25 s. `.sheet-head` has `touch-action: none`, and the Close button is at least 44 px. While open, give `.viewer` enough bottom padding to scroll the picture to the top.
- [x] T076 [US8] In `web-client/src/studio/studio.css`, add `.settings-sheet` to the `prefers-reduced-motion: reduce` block with `transition: none`.
- [x] T077 [US8] In the `max-width: 720px` block of `web-client/src/studio/studio.css`, raise `.studio .share .tool-btn` from `min-height: 58px` to `65.5px`. Its selector already wins over the 44 px of `(pointer: coarse)`; keep it that way.

**Checkpoint**: T069 and T070 pass. The panel works on a phone-size screen, and wide screens are unchanged.

## Phase 16: Polish for Story 8

- [x] T078 [P] Add a dated note to FR-026 of `specs/003-visualization-studio/spec.md` that FR-019 to FR-021 of `specs/007-kaleidoscope-random/spec.md` now say where the settings are on phones, and add the steps of SC-008 to `specs/007-kaleidoscope-random/quickstart.md`.
- [x] T079 Run `npm test`, `npm run test:gpu` and `npm run build` in `web-client/` on Node 24, and report any failure with its output. Fix tests that find Presets or Settings only if the markup really changed for them.
- [x] T080 Open `/studio/audio-dunes`, `/studio/kaleidoscope-custom` and one visualization with many settings in a real browser at 390 × 844, light and dark, and give the user pictures of the panel closed and open, and of the share buttons. Check that the picture keeps its frame rate while the panel slides.
- [ ] T081 [US8] The user tries it on a real phone, in Safari on an iPhone if possible (SC-008): swiping the panel shut must not reload or scroll the page, and a text setting must stay visible above the on-screen keyboard. Tune `web-client/src/studio/studio.css` if needed.

## Phase 17: User Story 9 - The presets in turn (Priority: P1) 🎯 MVP

**Goal**: Kaleidoscope custom has the preset "All in turn", which fades from preset to preset every 20 seconds.

**Independent test**: choose it and watch for two minutes: Original, Snowflake, Mandala, Neon, Carpet, then Original again, with the microphone still on.

**Design**:

- A preset in this studio is only a set of setting values, so "All in turn" switches on a new setting, `inTurn` ("Change between the presets", off by default). The rest happens inside the instance. The studio applies a preset by starting a new instance on a new canvas, which ends the microphone, so the presets must **not** be changed from outside.
- A **look** is `DEFAULTS` plus the values of a preset, without the voice settings (`bass`, `mid`, `treble`, later `sensitivity`) and `inTurn`. Two presets with the same look take one turn, so "Loud voice" (the look of Original) has none. The voice settings always come from the visitor's settings.
- A fade draws two whole pictures over each other. Mirrors (4, 6, 8, 12) and palettes have nothing in between, so blending the numbers would jump.
- The animated sweep of `web-client/src/studio/core/sweep.js` is not used: it changes the settings themselves, in hard steps.

### Tests (write first; they must fail)

- [ ] T082 [P] [US9] In a new `TESTS/studio/kaleidoscope/turns.test.js`, test `KAL/turns.js`. `turnsOf(custom.presets, DEFAULTS)` names Original, Snowflake, Mandala, Neon and Carpet, in this order; a preset added to the list with `{ zoom: 2 }` gets a turn, one with only `{ treble: 2 }` or with `inTurn: true` does not; no look contains a voice setting. `createTurns(list)`: the first look shows for 1200 steps (`STAY_S` 20 × 60), then the second with `mix` rising from 0 to 1 in 90 steps (`FADE_S` 1.5) and `leaving` null afterwards; after 6000 steps the first is back; with `step({ fade: false })` there is never a `leaving`; `reset()` starts over; a list of one never changes.
- [ ] T083 [US9] In `TESTS/studio/kaleidoscope/kaleidoscope.test.js`, test the instance with `inTurn: true` and `turns: turnsOf(custom.presets, DEFAULTS)` over the fake renderer: during each turn the last `render` has that preset's `segments`, `zoom`, `warp`, `sparks`, `saturation`, `contrast` and `lut`; during a fade there are two `render` calls per frame, the leaving look first with no opacity, then the new one with `opacity` equal to `mix`, both with `samples: 1`; a look with Spin starts at angle 0 and keeps turning while it leaves; the phase never jumps; after `setQuality("low")` there is one call per frame; `reportStats` gets `{ nowShowing: "Snowflake" }` once per change, and `null` when `inTurn` is switched off; switching it off draws the visitor's own settings at once; `controller.destroy` is not called during a whole round. Without `inTurn`, a run of 300 steps gives the same `render` arguments with and without `turns`.
- [ ] T084 [P] [US9] In `TESTS/gpu/kaleidoscope.gpu.test.js`, test the real shader: `renderer.render(b, opacity 0.5)` over `a` is the mean of both pictures within 2 of 255 in every colour channel, and every pixel stays opaque; with the preset "in-turn", no frame of the first change (steps 1200 to 1290, drawn each step) differs from the one before by more than 3 times the largest difference in the 90 steps before it; after the change the picture is not the one of Original (`imageDiff` over 5).

### Implementation

- [ ] T085 [US9] Create `KAL/turns.js`, pure, without imports: `STAY_S = 20`, `FADE_S = 1.5`, `VOICE_KEYS`, `turnsOf(presets, defaults)` → `[{ id, name, look }]`, and `createTurns(list)` → `{ step({ fade }), reset(), current, leaving, mix }`. It counts steps, not milliseconds, so that a pause and a hidden tab do not count and every run is the same. The stay begins with the fade. `defaults` is a parameter because `KAL/instance.js` will import this file.
- [ ] T086 [US9] In `KAL/shaders/kaleidoscope.frag.glsl`, add `uniform float uOpacity` and write it as the alpha of `outColor`. In `KAL/renderer.js`, `render(s)` always sets `uOpacity: s.opacity ?? 1`, and draws with `{ blend: "alpha" }` only when it is under 1. When there is a smaller target, both pictures go into it, and it is stretched after each. The canvas has no alpha channel (`_shared/gpu/context.js`), so the page never shines through.
- [ ] T087 [US9] In `KAL/instance.js`: add `inTurn: false` to `DEFAULTS` and the option `turns = []`. When `v.inTurn` is true and there are turns, `step()` moves them on (`fade` is false at quality Low), the speed and the look come from the current turn, and each showing look has its own palette and turned angle, starting at 0. `draw()` renders the leaving look and then the current one with `opacity: mix`, both with one sample, so a fade never costs more than two pictures. Call `ctx.reportStats?.()` when the look changes, at the start, and with `null` when `inTurn` is switched off. `update()` starts from the first look when `inTurn` is switched on, and leaves the turns alone for any other setting. `reset()` starts over. Add the turns to `__debug`.
- [ ] T088 [US9] In `KAL/custom.js`: move the presets to a constant `PRESETS`; append `{ id: "in-turn", name: "All in turn", values: { inTurn: true, bass: 1.8, mid: 1.7, treble: 1.6 } }`; add the setting `inTurn` as the first one (`type: "toggle"`, "Change between the presets"); give the settings of the groups Mirrors, Pattern and Colour `when: (v) => !v.inTurn`; pass `turnsOf(PRESETS, DEFAULTS)` through `createKaleidoscope(canvas, config, ctx, { turns })` in `KAL/create.js`. Leave `KAL/index.js` without turns. The picture of the catalog stays "Mandala".
- [ ] T089 [US9] Watch a whole round in a real browser (`npm run dev` in `web-client/`, `/studio/kaleidoscope-custom`) at 1920 × 1080 and 390 × 844, and correct `STAY_S`, `FADE_S` or the order in `KAL/turns.js` if a change looks like a jump. Look at the first moment of a fade with quality High: the edges change from four samples to one there. If that shows, draw the leaving look with four.

**Checkpoint**: T082 to T084 pass, as does "Kaleidoscope custom opens as exactly the same picture as Kaleidoscope". The preset can be shown by itself.

## Phase 18: User Story 10 - More sensitive to each range of sound (Priority: P1)

**Goal**: low, middle and bright sounds each move the picture clearly, soft speech too, and louder still moves it more.

**Independent test**: the same voice at Sensitivity 1 and with the preset's values, at several levels.

**Why "more strength" is not enough** (measured on 2026-12-31 with today's code):

| Cause | Where | Fixed by |
|---|---|---|
| The voice detector ignores a voice under −45 dBFS: at −44 the picture moves, at −46 nothing does, whatever the strengths. The microphone runs without automatic gain, so soft speech is often there. The gate of −52 in `KAL/mapping.js` (T040) comes after it and never gets such a voice | `web-client/src/studio/audio/features.js` | T094 to T097 |
| Strengths of 3 ("Loud voice") reach the limits of the shader at 0.6 of 0.9. Above that the picture only switches on and off | `KAL/mapping.js`, the preset | T096, T098 |

**The new rule**, with `s` = Sensitivity (1 to 3) and `k = min(1, s − 1)`:

- Voice detector: from `−45 − 10·k` dBFS. Its other rules stay: 9 dB over the noise floor, most of the energy in the voice range, not flat.
- Gate of the mapping: `−52 − 4·k` dBFS. **Not lower than −56**: with the 3 dB of hysteresis in `audio/levels.js`, a range without any sound would otherwise count as more than 0.
- Response: `level^(0.65 / s) × strength`.

Expected with the preset (`s` = 2, strengths 1.8, 1.7, 1.6), after a second at 0.9. The limits are 0.75, 0.30 and 0.80:

| Level | Swell | Brightness | Sparks | Times the defaults (low, middle, bright) |
|---|---|---|---|---|
| 0.5 | 0.51 | 0.21 | 0.54 | 2.7, 2.5, 2.4 |
| 0.6 | 0.60 | 0.24 | 0.64 | 2.3, 2.1, 2.0 |
| 0.7 | 0.67 | 0.27 | 0.71 | 2.0, 1.9, 1.8 |
| 0.9 | 0.75 | 0.30 | 0.80 | 1.8, 1.7, 1.6 |

### Tests (write first; they must fail)

- [ ] T090 [P] [US10] In `TESTS/studio/audio/features.test.js`, test the option `voiceGate` of `createFeatureExtractor`, a function that returns dBFS: with −55, a voice at −50 dBFS after a quiet second counts as voice, and a hum under 80 Hz, white noise and a voice less than 9 dB over the noise floor at the same level do not; it is asked at every frame, so a new value acts at once; without the option, a voice at −46 dBFS still does not count and all frames of the existing cases are the same.
- [ ] T091 [P] [US10] In `TESTS/studio/audio/audioController.test.js`, `TESTS/studio/audio/audioSession.test.js` and `TESTS/app/nativeSession.test.js`: `setVoiceGate(db)` before a session and during one reaches the extractor through the session's option `voiceGate`; a new controller starts at `VOICE_GATE_DB`; both session factories work without the option.
- [ ] T092 [US10] In `TESTS/studio/kaleidoscope/kaleidoscope.test.js`: Sensitivity 1 gives exactly the numbers of no Sensitivity, step by step; with the preset's values, 60 steps at 0.9 and then 60 at 0.5, 0.6, 0.7, 0.8 or 0.9 give values that rise strictly with the level, are at least 2.3 times the defaults at 0.5 and 1.9 times at 0.6, and pass the shader's limits (0.75 / 0.42, 0.3 / 0.18, 0.8 / 0.5) by 2 % at most; a voice frame at −50 dBFS (every level 0.17) gives values over 1; a voice with `treble: 0` gives a `sparkle` of exactly 0; sound that is not voice gives exactly 0 at Sensitivity 3; the instance calls `setVoiceGate(-45)` at Sensitivity 1 and `-55` at 2 and 3, at the start and on `update()`, and works with a controller that has no `setVoiceGate` (Random's).
- [ ] T093 [P] [US10] In `TESTS/gpu/kaleidoscope.gpu.test.js`, with the existing `speak()` at level 0.6 after 60 steps at 0.9, once for each range alone: measure the difference from the silent picture with the preset's voice values and at the defaults, write both into the log, and require that the preset's is larger in each of the three. The brightness test at strengths of 3 also runs with `sensitivity: 3` and keeps its limit of 1.3.

### Implementation

- [ ] T094 [US10] In `web-client/src/studio/audio/features.js`: export `VOICE_GATE_DB`, and give `createFeatureExtractor` the option `voiceGate = () => VOICE_GATE_DB`, used where the constant is compared today. Change none of the other rules. The fluid and the dunes share this file and pass nothing.
- [ ] T095 [US10] Add the option `voiceGate` to `createAudioSession` in `web-client/src/studio/audio/audioSession.js` **and** in `web-client/src/app/nativeSession.js`, which takes its place in the apps, and hand it to the extractor. In `web-client/src/studio/audio/audioController.js`, add `setVoiceGate(db)`, which keeps the value for the next session too, and pass `voiceGate: () => value` to `createSession`.
- [ ] T096 [US10] In `KAL/mapping.js`: `step(frames, { bass, mid, treble, sensitivity = 1 })` follows the rule above for its gate and its curve; export `voiceGateFor(sensitivity)`. `MAX_VOICE` stays 3. Do not pass the number on to `levels.step()` as `sensitivity`: that name means "auto", "low", "medium" or "high" there. Leave `web-client/src/studio/audio/levels.js` alone.
- [ ] T097 [US10] In `KAL/instance.js`: add `sensitivity: 1` to `DEFAULTS`, and call `controller.setVoiceGate?.(voiceGateFor(v.sensitivity))` at the start and in `update()`.
- [ ] T098 [US10] In `KAL/custom.js`: add `range("sensitivity", "Sensitivity", 1, 3, 0.1, "Voice")` as the first of the Voice settings, and `sensitivity: 2` to the preset "in-turn". Add `sensitivity` to `VOICE_KEYS` in `KAL/turns.js`. Leave "Loud voice" as it is.

**Checkpoint**: T090 to T093 pass, and the tests of the fluid, the dunes and Random pass unchanged.

## Phase 19: Polish for Stories 9 and 10

- [ ] T099 [P] Say it to the visitor: `howItWorks` in `KAL/custom.js` (the preset, how long a look stays, Sensitivity), and one new step in `specs/007-kaleidoscope-random/quickstart.md`: choose "All in turn" **first**, then press Microphone, because choosing a preset ends the microphone. No text may contain a phrase of `FORBIDDEN` in `web-client/build/checkAppBuild.js`, because the apps show it too.
- [ ] T100 [P] Bring the documents up to date: §1 to §4 of `specs/007-kaleidoscope-random/contracts/kaleidoscope-module.md`, the settings in `specs/007-kaleidoscope-random/data-model.md`, `turns.js` in `specs/007-kaleidoscope-random/plan.md`, and in `specs/007-kaleidoscope-random/research.md` a new R8 (why inside the instance, why a fade of two pictures) and a note under R3 (the detector's limit, and that the −48 dBFS of Story 6 was tested with made-up frames only). Add dated notes to FR-021 in `specs/006-sync-audio-visual/spec.md` and to `specs/006-sync-audio-visual/contracts/audio-client.md`. Do not delete the old text.
- [ ] T101 Run in `web-client/` with Node 24: `npm test`, `npm run test:gpu` with `--maxWorkers=4`, `npm run build` and `npm run build:app`. Report any failure with its output.
- [ ] T102 Open "All in turn" in a real browser with generated voice frames: 60 fps also during the fades, and no "Lowered quality" message because of one. Record a video over a change and stay in full screen over another. Give the user a picture of each look and of one moment in a fade, and the same moment silent, at the defaults and with the preset.
- [ ] T103 [US10] The user leaves "All in turn" running, and speaks softly and normally into a real microphone with the server running (SC-009, SC-010). Tune `STAY_S` in `KAL/turns.js` and the preset's values in `KAL/custom.js` if needed. If a noisy room moves the picture now, raise the −55 in `KAL/mapping.js`.

## Dependencies

- Phases 1 to 5 are done, apart from T011 and T012, which need the user and block nothing.
- T013 → Story 4 → Story 5 → Polish. Story 5 follows Story 4 because both edit `mapping.js`, `camera.js`, `config.js` and `common.glsl`.
- Within Story 4: T014, T015 → T016 → T017 to T020 → T021 → T022.
- Within Story 5: T023, T024 → T025 → T026; T027 → T028 → T029; both → T030 → T031.
- T034 needs Stories 4 and 5. T035 and T036 come last.
- Story 6 depends on no open task: T037 → T038, T039 → T040 to T042 → T043 → T044, T045 → T046, T047 → T048.
- Story 7 depends on no open task: T049 → T050, T051 → T052 to T055 → T056, T057 → T058 → T059, T060, T061 → T062 → T063 → T064 to T066 → T067 → T068. T056 to T060 leave the dunes broken until all are done, so commit them together.
- Story 8 depends on no open task and shares no code with Story 7: T069, T070 → T071, T072 → T073 → T074 → T075 → T076 → T077 → T078, T079 → T080 → T081. T077 can also be done first, by itself.
- Story 9 depends on no open task: T082 to T084 → T085, T086 → T087 → T088 → T089. T087 and T088 belong into one commit: a test compares `DEFAULTS` with the settings of Kaleidoscope custom.
- Story 10 needs T088 only for the preset (T098); the setting works without Story 9. T090 to T093 → T094 → T095 → T096 → T097 → T098. T097 and T098 also belong into one commit.
- T099 and T100 need both stories. Then T101 → T102 → T103.

## Parallel examples

- **Story 4**: T014 and T015 together; later T020 beside T019.
- **Story 5**: T023 and T024 together (they pass once T028 exists); then T025–T026 beside T027–T028.
- **Polish**: T032 and T033 together.
- **Story 6**: T038 and T039 together, then T044 and T045 together. T040, T041 and T042 are in different files but are tuned as one, so do them in order.
- **Story 7**: T050 and T051 together; T052 and T053 together, beside T054 then T055 (one file); T059, T060 and T061 together after T058; T064 and T065 together.
- **Story 8**: T069 and T070 together; T071 beside T072 (different files). T073 and T074 share `Viewer.jsx`, and T075 to T077 share `studio.css`, so do those in order. All of Story 8 can run beside Story 7.
- **Story 9**: T082 and T084 together, beside T083; then T085 beside T086.
- **Story 10**: T090, T091 and T093 together, beside T092. T094 and T095 (the sound) can be done beside T085 to T088 (the picture). From T096 on, both stories share `instance.js` and `custom.js`: one after the other.
- **Polish for Stories 9 and 10**: T099 and T100 together.

## Implementation strategy

1. **MVP**: Story 4 alone (T013–T022). It fixes the bouncing and can be shown by itself.
2. Add Story 5 for the dark colours, then Polish.
3. Random shows the dunes with their defaults, so it gets both changes with no work of its own.
4. Story 6 (T037–T043) came next and can be shown by itself. Random gets it too.
5. Then: Story 7 (T049–T063) is the next increment. Random shows the dunes with their defaults, so it gets this too.
6. Story 8 (T069–T077) is a separate increment, before or after Story 7. T077 alone gives the taller buttons at once.
7. Next: Story 9 (T082–T089) is the MVP of the new request: the presets take turns, already with stronger voice settings. Story 10 (T090–T098) then adds what the strengths alone cannot give. Kaleidoscope and Random stay as they are.
