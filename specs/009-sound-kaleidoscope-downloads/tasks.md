---
description: "Tasks for sounds and music in Sync Audio Visual, one Kaleidoscope, and the app's downloads"
---

# Tasks: Sounds and music, one Kaleidoscope, and the app's downloads

**Input**: Design documents from `specs/009-sound-kaleidoscope-downloads/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/sound-detection.md](./contracts/sound-detection.md), [quickstart.md](./quickstart.md)

**Tests**: Included, and written first. The present tests assert "voice only" and must change with it (SC-006).

**Organization**: One phase for each user story. **(user)** marks what only the user can do, or what needs their yes. Commit after each phase; stage files by name, because other sessions share this folder.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story in spec.md

**Paths**: `STUDIO` = `web-client/src/studio`, `APP` = `web-client/src/app`, `TESTS` = `web-client/src/__tests__`, `VIS` = `web-client/src/studio/visualizations`. How to run each test: [quickstart.md](./quickstart.md).

---

## Phase 1: Setup

**Purpose**: A known starting point, and the user's own sound

- [X] T001 Run `npm test`, `npm run build` and `npm run build:app` in `web-client/`, and `dotnet test --solution BrainHarness.slnx`, before any change. Write the numbers into `specs/009-sound-kaleidoscope-downloads/measurements.md`. Report failures that are there already.
- [X] T002 [P] Mark the replaced requirements, each with "*(Replaced on 2026-12-31 by FR-001 of `specs/009-sound-kaleidoscope-downloads/spec.md`: sounds and music count too.)*": FR-021 and FR-042 in `specs/006-sync-audio-visual/spec.md`, FR-005, FR-013 and FR-026 in `specs/007-kaleidoscope-random/spec.md`. In FR-021 this concerns the detector, not what the fluid does with the levels.
- [ ] T003 **(user)** Make the recording of `specs/009-sound-kaleidoscope-downloads/quickstart.md` § The recording before the fix, in the installed app 1.0.0. Phase 3 does not wait for it; T017 does.

---

## Phase 2: Foundational

No tasks: the three stories share no new code.

---

## Phase 3: User Story 1 - Sounds and music move the pictures (Priority: P1) 🎯 MVP

**Goal**: Music, singing, speech and short sounds move all four visualizations for as long as they last; the room's steady noise does not.

**Independent Test**: 30 s of music beside the microphone moves the picture to the end; it rests within 2 s afterwards.

### Tests for User Story 1

> Write them first, and see them fail.

- [X] T004 [P] [US1] Write `TESTS/helpers/sounds.js`: deterministic generators at 22,050 Hz for white, pink and rumbling noise, a fan with hum (120 and 240 Hz), speech-like syllables with pauses, a held note with vibrato, singing without pauses, chords with a beat, and claps; plus `mix(sound, background, { soundDb, backgroundDb, leadS })` and `detect(samples, { sampleRate, fftSize, hopSize, soundGate })`, which runs `STUDIO/audio/analysis/fftCpu.js` and `createFeatureExtractor` and returns the frames. No `Math.random`, no sound files.
- [X] T005 [US1] Write `TESTS/studio/audio/soundDetection.test.js` with T004, for 22,050/512/256 and 44,100/1,024/512: SC-001 (held note 8 s and singing 30 s at least 95%; chords in every 5-second part), SC-002 (four noises at −50 and −30 dBFS, 40 s, 0 frames), SC-003 (fan switched on), speech and chords over rumble of −28 dBFS, each clap heard, digital silence at the start left out, nothing before 22 frames, sound already playing at the start heard within 5 s for speech, a steady 1 kHz tone from the start never heard, `reset()` learns again.
- [X] T006 [US1] Change the part "voice detection" of `TESTS/studio/audio/features.test.js` to the rules of `contracts/sound-detection.md`. Keep: active after silence (now 3 frames), 15 frames of hold, the quiet rooms, the gate asked at every frame, −50 dBFS only with the lower gate. Turn round: hiss, hum and high hiss over a quiet room count now; two loud frames alone still do not. Add: `above` is 0 for background alone, and with a sound over rumble its bass is that of the sound without the rumble within 3 dB; the measured levels are the same as before the change.

### Implementation for User Story 1

- [X] T007 [US1] Write the detector of `contracts/sound-detection.md` into `STUDIO/audio/features.js` in place of the voice detection: the constants by their names, `soundGate` in place of `voiceGate`, and the frame of `data-model.md` § 1 with `sound`, `soundActive`, `soundOnset` and `above`. Allocate nothing per frame beyond the frame itself. T005 and T006 pass.
- [X] T008 [US1] In `STUDIO/audio/levels.js` use `held.above ?? held`, `soundActive`, `soundOnset`, and call the result `sounding`; correct the comments. Change `TESTS/studio/audio/levels.test.js`: frames without the new fields still count, and steady rumble under a sound does not raise the bass.
- [X] T009 [P] [US1] In `STUDIO/audio/featureStore.js` store `sound` and `soundActive`, and set the format to `sync-audio-visual/features@2`. Change `TESTS/studio/audio/featureStore.test.js`.
- [X] T010 [US1] Carry the new names through: `setVoiceGate` → `setSoundGate`, `voiceGate` → `soundGate`, `VOICE_GATE_DB` → `SOUND_GATE_DB` in `STUDIO/audio/audioController.js`, `STUDIO/audio/audioSession.js` and `APP/nativeSession.js`; `voiceGateFor` → `soundGateFor` in `VIS/kaleidoscope/mapping.js` and `instance.js`; `voiced` → `sounding` in `VIS/audioFluid/` and `VIS/audioDunes/` (`mapping.js`, `camera.js`, `instance.js`). The dunes take their 32 ranges from `above.spectrum`. Names inside shaders and the knob keys stay. Change the tests that use the old names in `TESTS/studio/audio/`, `TESTS/studio/audioFluid/`, `TESTS/studio/audioDunes/`, `TESTS/studio/kaleidoscope/`, `TESTS/app/nativeSession.test.js` and `TESTS/gpu/`. At the end `voiceActive`, `voiceOnset`, `voiceGate` and `VOICE_GATE_DB` are nowhere in `web-client/src`.
- [X] T011 [P] [US1] Texts that both versions have: "How it works" in `VIS/audioFluid/index.js`, `VIS/audioDunes/index.js` and `VIS/random/index.js` say that music, singing, speech and other sounds move the picture, and that steady noise such as a fan, hum or hiss is ignored after some seconds. In `STUDIO/audio/audioController.js`: `NO_SOURCE` "off — press Microphone and play or say something", `SOURCE_NOTE` "… and the sound's levels from 0 to 1". Change the tests that quote them.
- [X] T012 [P] [US1] Summaries of the fluid and the dunes in `STUDIO/core/wording.js` ("Play music, sing or speak into your microphone: the server analyses the sound with FFTW and …") and `APP/wording.js` (the same, "analysed on this device"). Keep the swap rules of `TESTS/app/swaps.test.js`, and what `web-client/build/checkAppBuild.js` forbids in the apps.
- [X] T013 [US1] Correct the comments that say "voice only" in `VIS/audioFluid/`, `VIS/audioDunes/`, `VIS/kaleidoscope/mapping.js`, `STUDIO/audio/demo.js` and the notes in `specs/006-sync-audio-visual/contracts/feature-dataset.md`, `audio-client.md`, `audio-fluid-module.md` and `audio-dunes-module.md` (a line that points to `contracts/sound-detection.md` is enough).
- [X] T014 [US1] In `app/checks/studio.mjs` reword the step "the voice in the test signal is heard as a voice" and its comments: the signal is heard, a steady tone is background. The limits stay (a tone: levels 0; the signal: over 0.2 each).
- [X] T015 [US1] Run `npm test` and `npm run test:gpu` with `--maxWorkers=4` in `web-client/`, both builds, and `app/checks/windows.mjs` on a fresh Debug build. Correct what fails. Measure the time of one `extract()` call before and after; it must stay under 0.2 ms. Write the numbers into `specs/009-sound-kaleidoscope-downloads/measurements.md`.
- [X] T016 [US1] Try the whole path without a person: Chromium with `--use-file-for-fake-audio-capture=<wav>` (music and a held note from T004, written to the scratch folder, not the repository) against the C# server, in all four visualizations. Levels must stay over 0 to the end. Write the result into `specs/009-sound-kaleidoscope-downloads/measurements.md`.
- [ ] T017 [US1] Read the recording of T003: frames a second, gaps in the timestamps, levels of the four parts. **Only if** frames are missing or the levels do not follow the sound: find the cause in `app/Maui/Platforms/Windows/WasapiMicrophone.cs` (blocks flagged `DataDiscontinuity`, raw mode against Windows' normal mode, time of the last sample) and correct it, with a test in `tests/App.Tests/` where it can be tested without a microphone. Write what was found into `specs/009-sound-kaleidoscope-downloads/research.md` as R7, also when nothing was wrong.

**Checkpoint**: the website and a Debug build of the app follow music to its end.

---

## Phase 4: User Story 2 - One Kaleidoscope (Priority: P2)

**Goal**: One entry "Kaleidoscope", with settings. Nothing old breaks.

**Independent Test**: Four cards in the section; `/studio/kaleidoscope` opens the one with settings.

### Tests for User Story 2

- [ ] T018 [P] [US2] Change the tests that count or name the entries: four addresses in `TESTS/studio/studio.test.jsx`, 28 in `TESTS/openGraph.test.js`, only `audio-random` without settings in `TESTS/studio/settingsSheet.test.jsx`, `NO_SWEEP` in `TESTS/studio/sweep.contract.test.js`, and the list in `TESTS/studio/random/random.test.js` (the fluid, the dunes and the internal kaleidoscope).
- [ ] T019 [P] [US2] Write `TESTS/studio/kaleidoscope/oldId.test.jsx`: `/studio/kaleidoscope` opens "Kaleidoscope" with its settings; a share link and a saved record of each old id open; an import file with both ids gives two items with the id `kaleidoscope-custom`; an unknown id still gives the notice.

### Implementation for User Story 2

- [ ] T020 [US2] In `STUDIO/catalog.js` remove the entry `kaleidoscope`, name `kaleidoscope-custom` "Kaleidoscope" with the summary "A glowing mirrored pattern that moves with sounds and music, with settings for mirrors, zoom, spin and colours.", and let `findEntry` lead the old id to it through a small table `MOVED = { kaleidoscope: "kaleidoscope-custom" }`.
- [ ] T021 [US2] In `VIS/kaleidoscope/custom.js` set the name "Kaleidoscope", write "How it works" without the removed version and with sounds and music, name the group "Sound" and the preset "Loud". Ids, keys and defaults stay (`data-model.md` § 3).
- [ ] T022 [US2] In `VIS/kaleidoscope/index.js` and `VIS/random/visuals.js` say that this module is only for Random, and drop texts nobody sees any more. Correct the comments in `VIS/kaleidoscope/instance.js`, `create.js`, `turns.js`, `STUDIO/core/palettes.js` and `STUDIO/components/KnobPanel.jsx`.
- [ ] T023 [P] [US2] Delete `web-client/public/thumbs/kaleidoscope.webp`; `TESTS/studio/thumbnailFiles.test.js` passes.
- [ ] T024 [P] [US2] In `app/checks/video.mjs` open `/studio/kaleidoscope-custom`. Look for a fixed number of visualizations in `app/checks/studio.mjs` and correct it.
- [ ] T025 [US2] Run `npm test`, `TESTS/gpu/kaleidoscope.gpu.test.js`, `npm run build` and `npm run build:app` in `web-client/`. Open the catalog, both addresses and Random in a browser, and look at them on a narrow window too. Confirm that `/studio/kaleidoscope` answers 200 from the C# server with a fresh build. Numbers into `specs/009-sound-kaleidoscope-downloads/measurements.md`.

**Checkpoint**: Stories 1 and 2 are ready to deploy together.

---

## Phase 5: User Story 3 - Downloads of the app (Priority: P3)

**Goal**: "Get the app" offers version 1.0.1 for Windows.

**Independent Test**: Download from the live page on another computer, install, and try Story 1.

- [ ] T026 [P] [US3] In `app/Maui/BrainHarness.App.csproj` set `ApplicationDisplayVersion` to `1.0.1` and `ApplicationVersion` to `2`.
- [ ] T027 [P] [US3] In `docs/app.md` replace "Not decided yet" by the decision: with FFTW, under the GPL, and what that asks for with each version (tag, public source). Use `--with-fftw` in § Releasing, name 1.0.1 in the examples, and say that a version without the list is not shown.
- [ ] T028 [P] [US3] In `README.md` correct the number of visualizations (28), the section Sync Audio Visual (sounds and music, one Kaleidoscope) and "ignore other sounds".
- [ ] T029 [US3] Run everything once more, as in `specs/009-sound-kaleidoscope-downloads/quickstart.md`, on the last commit. Then make the packages with `app/pack.ps1 windows`. Its own checks must pass, and `app/packages/` must hold the `.msi` and `.zip` of 1.0.1 with FFTW and its licence.
- [ ] T030 [US3] **(user)** Install `app/packages/VisualizationPlayground-1.0.1-windows-x64.msi` over 1.0.0 and try `quickstart.md` § Story 1 with the real microphone (SC-004). It closes T078 of `specs/008-csharp-maui/tasks.md` as far as it says the same. If something fails: back to T017, then T029.
- [ ] T031 [US3] **(user)** After a yes: push the branch, open the pull request, merge. If the merge changes any file of the app, make the packages again from `main` (T029). Tag that commit `v1.0.1` and push the tag.
- [ ] T032 [US3] **(user)** After a yes: start "Deploy web client" (`.github/workflows/deploy-web-client.yml`) by hand from `main`. The server needs no deploy.
- [ ] T033 [US3] Run `node app/release.mjs --with-fftw`. Compare `app/packages/website/downloads.json` with the two packages, and look at the page with `npm run dev`: two Windows files, 1.0.1, no Android.
- [ ] T034 [US3] **(user)** Run the printed `ssh` and `scp` commands in their order, packages first and `downloads.json` last. **From then on everyone can download the files.** Then remove the two 1.0.0 files from `/var/www/brain-harness/downloads/`.
- [ ] T035 [US3] Run `node app/release.mjs --check`, open the live page `/studio?view=apps`, follow the links to the source, the licence and the tag, and write the result into `specs/009-sound-kaleidoscope-downloads/measurements.md`.

**Checkpoint**: the live page offers the app the user has tried.

---

## Phase 6: Polish

- [ ] T036 [P] Bring `specs/007-kaleidoscope-random/quickstart.md` and `specs/008-csharp-maui/quickstart.md` in line: four cards, one Kaleidoscope, sounds and music, version 1.0.1.
- [ ] T037 Read the whole difference to `main` once more: no leftover "voice only", no unused code or texts, no sound files, no recording of the user. Set the status in `specs/009-sound-kaleidoscope-downloads/spec.md`.

T036 and the reading in T037 are best done before T029, so that the tagged source has them.

---

## Dependencies & Execution Order

- **T001** first. **T002** and **T003** any time after.
- **Story 1**: T004 → T005, T006 → T007 → T008, T009 → T010 → T011, T012, T013, T014 → T015 → T016. T017 needs T003 and T007.
- **Story 2**: needs no part of Story 1, but T021 and T011 both write texts about sound, so Story 2 comes second. T018, T019 → T020 → T021, T022, T023, T024 → T025.
- **Story 3**: needs Stories 1 and 2 complete. T026, T027, T028, T036, T037 → T029 → T030 → T031 → T032 and T033 → T034 → T035.
- **(user)** tasks block only this: T003 blocks T017; T030 to T032 and T034 block what follows them. T017 must be settled before T029.

## Parallel Example

```text
Setup:    T002 beside T001
Story 1:  T004 alone; then T009 beside T008; then T011 and T012 together
Story 2:  T018 and T019 together; then T023 and T024 together
Story 3:  T026, T027 and T028 together
```

## Implementation Strategy

**MVP**: Phases 1 and 3. The website can be deployed after them, and the user gets a Debug build that follows music.

**Then** Story 2, which goes out with the same deploy. **Last** Story 3, because a published file never changes: nothing is packed for the public until the user has heard it work.
