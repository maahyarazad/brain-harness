---
description: "Tasks for Kaleidoscope, Random, and the steady, dark dunes"
---

# Tasks: Kaleidoscope and Random for Sync Audio Visual

**Input**: Design documents from `specs/007-kaleidoscope-random/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/)

**Tests**: Included for Stories 4 and 5. Existing tests assert the old dunes behaviour and must change with it, and SC-004 needs a new one.

**Organization**: Phases 1 to 5 (T001–T012) are Kaleidoscope and Random, already built. Phases 6 to 9 (T013–T036) are the dunes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story in spec.md

**Paths**: `DUNES` = `web-client/src/studio/visualizations/audioDunes`, `TESTS` = `web-client/src/__tests__`.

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

## Dependencies

- Phases 1 to 5 are done, apart from T011 and T012, which need the user and block nothing.
- T013 → Story 4 → Story 5 → Polish. Story 5 follows Story 4 because both edit `mapping.js`, `camera.js`, `config.js` and `common.glsl`.
- Within Story 4: T014, T015 → T016 → T017 to T020 → T021 → T022.
- Within Story 5: T023, T024 → T025 → T026; T027 → T028 → T029; both → T030 → T031.
- T034 needs Stories 4 and 5. T035 and T036 come last.

## Parallel examples

- **Story 4**: T014 and T015 together; later T020 beside T019.
- **Story 5**: T023 and T024 together (they pass once T028 exists); then T025–T026 beside T027–T028.
- **Polish**: T032 and T033 together.

## Implementation strategy

1. **MVP**: Story 4 alone (T013–T022). It fixes the bouncing and can be shown by itself.
2. Add Story 5 for the dark colours, then Polish.
3. Random shows the dunes with their defaults, so it gets both changes with no work of its own.
