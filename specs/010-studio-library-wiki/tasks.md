---
description: "Tasks for the one-canvas Studio, the Library and the Wiki"
---

# Tasks: One-canvas Studio, a Library and a Wiki

**Input**: Design documents from `specs/010-studio-library-wiki/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/addresses.md](./contracts/addresses.md), [contracts/wiki-page.md](./contracts/wiki-page.md), [contracts/sound-version.md](./contracts/sound-version.md), [contracts/studio-stage.md](./contracts/studio-stage.md), [quickstart.md](./quickstart.md)

**Tests**: Included, and written first. Old links, saved records and silence are fixed by tests before the code changes (SC-001 to SC-003).

**Organization**: One phase for each user story. **(user)** marks what only the user can do, or what needs their yes. Commit after each phase; stage files by name, because other sessions share this folder.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story in spec.md

**Paths**: `STUDIO` = `web-client/src/studio`, `TESTS` = `web-client/src/__tests__`, `VIS` = `web-client/src/studio/visualizations`, `SPEC` = `specs/010-studio-library-wiki`. How to run each test: [quickstart.md](./quickstart.md).

---

## Phase 1: Setup

**Purpose**: A known starting point, and examples of everything that must keep working

- [X] T001 Before any change, run the web tests, the graphics tests, both builds and `dotnet test --solution BrainHarness.slnx`. In a production build, measure for `/studio` the scripts loaded and the time until the cards show (5 loads, Chrome, 20 Mbit/s and 40 ms). Write all numbers into `SPEC/measurements.md`. Report failures that are there already.
- [X] T002 [P] Write `TESTS/helpers/version101.js` with the code of today: for each of the 28 ids, `kaleidoscope` included, an address with and without `?c=` (made by `encodeConfig` with changed settings, as fixed strings), the addresses with `q`, `category`, `view` and `saved`, one saved record for each id, and one exported file.
- [X] T003 [P] Mark the replaced requirements, each with "*(Replaced on <date> by FR-… of `specs/010-studio-library-wiki/spec.md`.)*": FR-004 and FR-006 in `specs/003-visualization-studio/spec.md`; FR-001, FR-004, FR-005 and FR-010 in `specs/004-studio-home-sweep/spec.md`; FR-013 in `specs/006-sync-audio-visual/spec.md`; FR-001 and FR-009 in `specs/007-kaleidoscope-random/spec.md`.

---

## Phase 2: Foundational

**Purpose**: Sections and addresses, which Stories 1, 2 and 4 use

- [X] T004 Write `TESTS/studio/core/addresses.test.js`: every row of `SPEC/contracts/addresses.md` § 1 and § 2, all addresses of T002, unknown ids, the query kept, `leadOn` applied to its own result changes nothing, and `STUDIO` and `LIBRARY` together are the catalog.
- [X] T005 Write `STUDIO/core/addresses.js` with the five functions of `SPEC/contracts/addresses.md` § 3, and add `STUDIO` and `LIBRARY`, derived from the category, to `STUDIO/catalog.js`. T004 passes.

**Checkpoint**: Nothing visible has changed.

---

## Phase 3: User Story 1 - The Library (Priority: P1) 🎯 MVP

**Goal**: The 24 visualizations without sound have a section of their own, and everything old still opens.

**Independent Test**: `/library` with search works; a link, a saved record and a file from version 1.0.1 open with their settings.

### Tests for User Story 1

> Write them first, and see them fail.

- [X] T006 [P] [US1] Write `TESTS/studio/library.test.jsx`: `/library` lists 24 in five categories with counts; search and category write `/library?q=…&category=…`; a card's address is `/library/<id>`; "← Library" goes back with the search kept; the header has Studio, Library, My visualizations and Get the app with `aria-current` (Wiki joins with T019); an unknown id shows the message; `/studio` lists the sound visualizations.
- [X] T007 [P] [US1] Write `TESTS/studio/oldAddresses.test.jsx` with T002: each old address opens the right visualization with the right settings, and `history.length` does not grow; saved records open; the exported file imports; "Copy link" makes the new address.
- [X] T008 [P] [US1] Change `TESTS/openGraph.test.js`: the files of `SPEC/contracts/addresses.md` § 4 without those of the Wiki; the pages of old addresses carry the new one as `canonical` and `og:url`. Change `TESTS/bootManifest.test.js`: of the pictures, only those of `STUDIO` are listed.

### Implementation for User Story 1

- [X] T009 [US1] In `web-client/src/Root.jsx` let `/library…` and `/wiki…` through to the page, with the address's hash. `STUDIO/StudioPage.jsx` applies `leadOn`: it shows the new address at once and then replaces the old one, so the Playground does not load the catalog.
- [X] T010 [US1] Give `STUDIO/components/CatalogGrid.jsx` the entries and categories as props (the "/" key and the texts stay), and let `STUDIO/components/CatalogCard.jsx` use `addressOf`. Write `STUDIO/pages/LibraryPage.jsx`: the grid with `LIBRARY`, and the viewer with "← Library".
- [X] T011 [US1] Make `STUDIO/StudioPage.jsx` the frame: route from `parseRoute`, the header of `SPEC/contracts/addresses.md` § 5, the Library page loaded with `lazy()`, and `/studio` as a grid with `STUDIO` until Story 4. "My visualizations", "Get the app" and "Licences" stay. The header gets its entry Wiki only with T030, so that no link leads nowhere; until then `/wiki` opens the Library.
- [X] T012 [US1] Use `addressOf` for every address with an id: `STUDIO/core/shareLink.js` (`buildShareUrl`), `STUDIO/components/Viewer.jsx` (way back, opening another one, for example the Mandelbrot set's Shift+click to the Julia set), `STUDIO/components/MyVisualizations.jsx`. A search for `"/studio/` in `web-client/src` finds nothing outside `addresses.js`, `Root.jsx` and the development pages.
- [X] T013 [US1] Style the header, with room for five entries, in `STUDIO/studio.css` for 320, 720 and 1,200 px: nothing scrolls sideways, and each entry is at least 40 px high for a finger.
- [X] T014 [P] [US1] In `web-client/build/openGraph.js` write the files of T008, in `web-client/build/bootAssets.js` list only the pictures of `STUDIO`, and correct `APP_DESCRIPTION` in `web-client/src/site.js`.
- [X] T015 [US1] Change the existing tests that open Library visualizations under `/studio` or count cards: `TESTS/studio/studio.test.jsx`, `navigation.test.jsx`, `settingsSheet.test.jsx`, `shareMenu.test.jsx`, `fullscreen.test.jsx`, `sweep.ui.test.jsx`, `render/catalog.render.test.jsx`, `core/shareLink.test.js`, `TESTS/app/*.test.jsx`. Change only addresses and counts; anything else that fails is a fault.
- [X] T016 [P] [US1] Change the apps' checks to the new addresses: `CARDS` counts the Library, `/library/julia`, Back to `/library`, and one old address that must lead on, in `app/checks/studio.mjs`, `android.mjs`, `installer.mjs`, `windowsPackage.mjs` and `video.mjs`.
- [X] T017 [US1] Run the web tests, both builds and `app/checks/windows.mjs`, and try Story 1 of `SPEC/quickstart.md` in a browser, with one link copied from the live website. Commit.

**Checkpoint**: The Library can be published by itself. Nothing old is broken.

---

## Phase 4: User Story 2 - The Wiki, and Settings in its place (Priority: P2)

**Goal**: 28 pages explain everything; the viewers have room for the settings.

**Independent Test**: "How it works" of any visualization opens its page, where each setting and preset of the panel is explained.

### Tests for User Story 2

- [X] T018 [P] [US2] Write `TESTS/studio/wiki.contract.test.js` with the tests 1 to 3 of `SPEC/contracts/wiki-page.md` § 3, without the seven sound versions, which come with Story 3.
- [X] T019 [P] [US2] Write `TESTS/studio/wikiPage.test.jsx`: the list with 28 pictures; a page with all its parts in the order of § 2; names, limits and defaults equal the module's; a preset's link opens the visualization with its settings; `/wiki/<id>#sound` scrolls to the section; an unknown id; the browser's title; the entry Wiki in the header; test 4 of § 3; the apps' wording through `web-client/src/app/wording.js`.
- [X] T020 [P] [US2] Write `TESTS/studio/viewerSide.test.jsx`: Presets and Settings are the first thing in `.viewer-side`; no explanation in the viewer; "How it works" leads to `wikiAddressOf`; interactive ones show their `controls` line, others none; on a phone the settings stay a panel that slides up. In `TESTS/studio/modules.contract.test.js` and `TESTS/studio/helpers/stubModule.js` replace `howItWorks` by: no module has it, and each interactive entry has `controls`.

### Implementation for User Story 2

- [X] T021 [US2] Write `STUDIO/wiki/index.js` and `STUDIO/wiki/shared.js` by `SPEC/contracts/wiki-page.md` § 1, and one finished page as the example for the others: `STUDIO/wiki/julia.js`.

> T022 to T027: start from the module's `howItWorks`, its knobs and presets, and its kernel. Check facts against the kernel, not from memory. Short sentences, no formulas without words.

- [X] T022 [P] [US2] Number patterns: `STUDIO/wiki/collatz-coral.js`, `ulam-spiral.js`, `recaman.js`, `times-table.js`, `pascal-mod.js`.
- [X] T023 [P] [US2] Fractals: `STUDIO/wiki/mandelbrot.js`, `chaos-game.js`, `l-system.js`, `barnsley-fern.js`.
- [X] T024 [P] [US2] Simulation: `STUDIO/wiki/game-of-life.js`, `elementary-ca.js`, `gray-scott.js`, `boids.js`, `langtons-ant.js`, `dla.js`, `fluid-simulation.js`.
- [X] T025 [P] [US2] Geometry and dynamics: `STUDIO/wiki/lorenz.js`, `double-pendulum.js`, `voronoi.js`, `fourier-epicycles.js`, `phyllotaxis.js`.
- [X] T026 [P] [US2] Algorithms: `STUDIO/wiki/sorting.js`, `maze.js`.
- [X] T027 [P] [US2] With sound: `STUDIO/wiki/audio-fluid.js`, `audio-dunes.js`, `kaleidoscope-custom.js`, `audio-random.js`: what counts as sound (`specs/009-sound-kaleidoscope-downloads/contracts/sound-detection.md`) in plain words, M, S and D, the readouts, and what "Download data" contains.
- [X] T028 [US2] Write `STUDIO/pages/WikiPage.jsx` (list and page) by `SPEC/contracts/wiki-page.md` § 2, and its styles in `STUDIO/studio.css`. No links to other websites: the apps open nothing outside.
- [X] T029 [US2] Add `controls` to the 16 interactive entries in `STUDIO/catalog.js`, for example Boids: "Move over the picture to attract the flock. Hold Shift to scare it."
- [X] T030 [US2] Load the Wiki page in `STUDIO/StudioPage.jsx` with `lazy()`, and add Wiki to the header. In `STUDIO/components/Viewer.jsx` remove the explanation, put the settings first, add the link "How it works" to the title bar and the `controls` line under the canvas, and change the canvas's `aria-label`. Delete `STUDIO/components/HowItWorks.jsx`.
- [X] T031 [US2] Remove `howItWorks` from all 28 modules in `VIS/`, and change the tests that quote it: `TESTS/studio/audioFluid/config.test.js`, `audioDunes/instance.test.js`, `fluid/module.test.js`, `core/quality.test.js`, `render/*.test.jsx`. Check first that every statement of the old texts is in the Wiki.
- [X] T032 [P] [US2] Add the Wiki's 29 preview files to `web-client/build/openGraph.js` and `TESTS/openGraph.test.js`, and describe the Wiki file in place of `howItWorks` in `docs/adding-a-visualization.md`.
- [X] T033 [US2] Run the web tests and both builds, look at all 28 pages and at viewers at 1,400, 900 and 390 px, try Story 2 of `SPEC/quickstart.md`. Commit.

**Checkpoint**: Every explanation has one place, and the side column is free for settings.

---

## Phase 5: User Story 3 - Seven visualizations move with sound (Priority: P3)

**Goal**: Phyllotaxis, Reaction–diffusion, Game of Life, Boids, Times-table circle, Julia set and Lorenz attractor have sound versions.

**Independent Test**: each moves slowly in silence, each range of music moves its own part, and it is calm 2 s afterwards.

### Tests for User Story 3

- [X] T034 [P] [US3] Write `TESTS/studio/audio/soundDrive.test.js`: the levels equal those of the Kaleidoscope of today for the same frames and strengths (numbers written down before the change); silence gives 0; `beat` and `ping` are above 0 for one step only.
- [X] T035 [P] [US3] Write `TESTS/studio/soundVersion/create.test.js` with an original that writes down its calls: one `update` or one `render` a picture; `rate` 0.25, 3 and more than 6; waiting while `isBusy`; pointer and keys passed on, M, S and D; `unsupported` passed on; `ctx.audio` used when given; the hidden `demo` setting plays the levels of `STUDIO/audio/demo.js`; `reset` leaves the microphone alone; `destroy` ends both.
- [X] T036 [P] [US3] Write the tests of `inject` in `TESTS/studio/soundVersion/inject.test.js` (processor) and `TESTS/gpu/inject.gpu.test.js` (both paths give the same cells; the chemical within the tolerance of `similar.grayScott`): cells become alive, the settings stay the same, nothing is read back, points outside 0 to 1 are ignored.
- [X] T037 [US3] Write one test file for each of the seven in `TESTS/studio/soundVersion/`: `phyllotaxis.test.js`, `grayScott.test.js`, `life.test.js`, `boids.test.js`, `timesTable.test.js`, `julia.test.js`, `lorenz.test.js`, with the 7 points of `SPEC/contracts/sound-version.md` § 4. For Boids also: the pointer attracts and Shift scares with and without sound, and beats do not take the pointer's place.

### Implementation for User Story 3

- [X] T038 [US3] Write `STUDIO/audio/soundDrive.js` out of `VIS/kaleidoscope/mapping.js` and `instance.js`, which then use it. T034 and the tests in `TESTS/studio/kaleidoscope/` pass unchanged.
- [X] T039 [US3] Write `VIS/soundVersion/create.js` by `SPEC/contracts/sound-version.md` § 1. T035 passes.
- [X] T040 [P] [US3] Add `inject(points)` to both paths of `VIS/life/` (`index.js`, `gpu.js`) and of `VIS/grayScott/` (`index.js`, `gpu.js`). T036 and all tests of the two originals pass.
- [X] T041 [P] [US3] Write `VIS/phyllotaxis/sound.js`, with its own drawing from `phyllotaxisPoints`.
- [X] T042 [P] [US3] Write `VIS/grayScott/sound.js`.
- [X] T043 [P] [US3] Write `VIS/life/sound.js`.
- [X] T044 [P] [US3] Write `VIS/boids/sound.js`, with the pointer's rules of `SPEC/contracts/sound-version.md` § 3.
- [X] T045 [P] [US3] Write `VIS/timesTable/sound.js`.
- [X] T046 [P] [US3] Write `VIS/julia/sound.js`, with `quality` of the original.
- [X] T047 [P] [US3] Write `VIS/lorenz/sound.js`.
- [X] T048 [US3] Add the seven entries with `original` and `controls` to `STUDIO/catalog.js`, in the order of `SPEC/data-model.md` § 1. Change the lists and counts in `TESTS/app/appBuild.test.js`, `TESTS/openGraph.test.js`, `TESTS/studio/studio.test.jsx`, `thumbnailFiles.test.js`, `sweep.contract.test.js` (`NO_SWEEP`) and `quality.catalog.test.js`. In `TESTS/studio/random/random.test.js` name the seven as "not in Random yet"; T066 removes that list.
- [X] T049 [US3] Write the section `sound` into the seven pages in `STUDIO/wiki/` (`phyllotaxis.js`, `gray-scott.js`, `game-of-life.js`, `boids.js`, `times-table.js`, `julia.js`, `lorenz.js`), and let `TESTS/studio/wiki.contract.test.js` cover all 35.
- [X] T050 [US3] Make the seven pictures in `web-client/public/thumbs/` at `/studio/__thumbnails`, with the hidden `demo` setting, so that they look different from the originals. `TESTS/studio/thumbnailFiles.test.js` passes.
- [X] T051 [US3] Write `TESTS/gpu/soundVersions.gpu.test.js`: for each of the seven the picture changes in silence and more with each range alone; a lost graphics context comes back; the processor path works for those that have one. Run all graphics tests: those of the originals pass unchanged.
- [X] T052 [US3] Let `STUDIO/dev/BenchPage.jsx` measure with sound: it switches the hidden `demo` setting on for every module that has one. Today it measures the fluid and the dunes in silence. Extend `TESTS/studio/core/bench.test.js` for it.
- [X] T053 [US3] Measure the seven on this computer's graphics card, at 1,200 × 900 and 1,920 × 1,080, with sound, 20 s each, and write the numbers into `SPEC/measurements.md`. Below 50 pictures a second: make it draw less (Julia set smaller, fewer seeds), and measure again. Story 4 does not start before.
- [X] T054 [US3] Run the web tests and both builds, and try Story 3 of `SPEC/quickstart.md` with the test signal. Commit.
- [ ] T055 [US3] **(user)** Try the seven with music and the microphone, and Boids with Shift, in `npm run dev`, as in `SPEC/quickstart.md` § Story 3. Say which moves too much or too little. Story 4 does not wait for it.

**Checkpoint**: 11 visualizations with sound, as cards at `/studio`.

---

## Phase 6: User Story 4 - One canvas in the Studio (Priority: P4)

**Goal**: `/studio` is one canvas with Random, and the pictures at its right side switch it.

**Independent Test**: open `/studio`, press Microphone, go full screen, pick three pictures: full screen stays, and the microphone keeps listening.

### Tests for User Story 4

- [ ] T056 [P] [US4] Write `TESTS/studio/audio/sharedAudio.test.js` by `SPEC/contracts/studio-stage.md` § 4: one session over three instances; panels and messages reach only the one attached last; the gate goes back; a detached one can no longer do anything; `destroy` ends the session.
- [ ] T057 [P] [US4] Write `TESTS/studio/viewerInPlace.test.jsx` by § 2: the same `.canvas-wrap`, a new `<canvas>`, the old instance destroyed once; notices, speed and readouts as new; playing and paused kept; a second change during loading wins; a failed load keeps the old picture; the focus moves; without `inPlace` a new viewer is mounted.
- [ ] T058 [P] [US4] Write `TESTS/studio/pictureStrip.test.jsx` by § 3: 150 ms and 400 ms; crossing quickly, a button held down and recording keep it closed; focus, handle and Escape; Ctrl+click is left to the browser; narrow or without a mouse it is a row, also after turning a phone; "Reduce motion".
- [ ] T059 [P] [US4] Write `TESTS/studio/studioStage.test.jsx` by § 1: `/studio` plays Random, `/studio/<id>` and a saved one with sound open in the stage, the address changes with a pick and Back returns; no cards; no side column for Random; `keepAwake` only after an action; leaving for the Library ends the microphone; a preset and Reset do not.
- [ ] T060 [US4] Change `TESTS/studio/random/random.test.js` by § 5: ten; the fluid only while listening, and gone 10 s after it ends; the next one is loaded in the background; a failed load; never twice in a row; the canvas of a slow one gets smaller and its pointer fits; `prepare`.
- [ ] T061 [P] [US4] Write `TESTS/firstPage.test.js`: from the bundle of a production build, the scripts that `/studio` needs before its first picture are at most 350 KB whatever Random starts with, and Library, Wiki and the other visualizations are not among them.

### Implementation for User Story 4

- [ ] T062 [US4] Write `STUDIO/audio/sharedAudio.js`. Let `VIS/random/instance.js` use it in place of its own `audioFor`. T056 passes.
- [ ] T063 [US4] In `STUDIO/components/Viewer.jsx` add `inPlace`, `audio` (given to the instance as `ctx.audio`) and waiting for `prepare(config)`. T057 passes, and all other viewer tests unchanged.
- [ ] T064 [P] [US4] Report recording from `STUDIO/components/ShareMenu.jsx` with `onRecordingChange`.
- [ ] T065 [P] [US4] Write `STUDIO/components/PictureStrip.jsx`. T058 passes.
- [ ] T066 [US4] Change `VIS/random/visuals.js`, `index.js` and `instance.js` to the ten of `SPEC/data-model.md` § 5, with `prepare`, loading in the background, `needsSound` and the smaller canvas. Remove the list "not in Random yet". T060 passes.
- [ ] T067 [US4] Write `STUDIO/pages/StudioStage.jsx` and use it in `STUDIO/StudioPage.jsx` for `/studio`, `/studio/<studio id>` and saved ones with sound, in place of the cards. T059 passes.
- [ ] T068 [US4] Write the styles in `STUDIO/studio.css`: `.viewer-wide`, the strip over the canvas and in full screen, the handle, the row, for 320, 720, 980 and 1,400 px. The canvas keeps its size when the strip opens.
- [ ] T069 [US4] Let `web-client/build/bootAssets.js` list what `SPEC/contracts/studio-stage.md` § 6 names, and change `TESTS/bootManifest.test.js`. T061 passes.
- [ ] T070 [US4] Make Random's picture again (`web-client/public/thumbs/audio-random.webp`: fluid, Julia set, Kaleidoscope, Boids), and correct its summary in `STUDIO/catalog.js` and its page `STUDIO/wiki/audio-random.js`: ten, and the fluid only while it listens.
- [ ] T071 [US4] In real Chrome, with the test signal as microphone: SC-006 (three picks in full screen, one question, one session), the strip by mouse, keyboard and touch, a recording while the mouse is at the right side contains no strip, turning a phone. Correct what fails, and write what was tried into `SPEC/measurements.md`.
- [ ] T072 [US4] Measure and write into `SPEC/measurements.md`: pictures a second of all ten inside Random and during their fades (SC-004), and the first page as in T001 (SC-005). Correct what misses its number.
- [ ] T073 [US4] Run the web tests, the graphics tests and both builds, and try Story 4 of `SPEC/quickstart.md`. Commit.
- [ ] T074 [US4] **(user)** Look at the Studio in `npm run dev` and say whether the strip is what the sentence "when user hovers on" meant (`SPEC/spec.md`, A1).

**Checkpoint**: The revamp is complete on the website.

---

## Phase 7: User Story 5 - The apps, version 1.1.0 (Priority: P5)

**Goal**: The Windows app has the same pages without network, and can be offered as 1.1.0.

**Independent Test**: installed over the version before, network off, Stories 1 to 4 work.

- [ ] T075 [P] [US5] Set version 1.1.0 and number 3 in `app/Maui/BrainHarness.App.csproj`.
- [ ] T076 [US5] Add to `app/checks/studio.mjs`: the first page plays Random without network; the 11 pictures; a pick keeps one microphone session; a Wiki page opens and says "on this device"; no "Get the app". Change what waits for cards at `/studio` in `app/checks/android.mjs`, `installer.mjs`, `windowsPackage.mjs` and `video.mjs`.
- [ ] T077 [P] [US5] Let `web-client/build/checkAppBuild.js` and `TESTS/app/appBuild.test.js` fail when a Wiki page in the apps' build has a text of the website.
- [ ] T078 [US5] Run `app/checks/windows.mjs` and `app/checks/video.mjs windows`, and the Android check in the emulator, if it is installed here (say so if not).
- [ ] T079 [US5] Make the packages with `app/pack.ps1 windows`, and run `app/checks/windowsPackage.mjs` and `app/checks/installer.mjs` on them. Write size and checksums into `SPEC/measurements.md`. Commit.
- [ ] T080 [US5] **(user)** Install 1.1.0 over the present version and try it with the network off, as in `SPEC/quickstart.md` § Story 5. "My visualizations" must be unchanged.

---

## Phase 8: Polish and release

- [ ] T081 [P] Describe Studio, Library and Wiki in `README.md`, `docs/app.md` and `docs/adding-a-visualization.md`: adding one to the Library, adding a sound version, adding a Wiki page.
- [ ] T082 [P] Add `/library`, `/library/julia`, `/wiki` and `/wiki/boids` to the page addresses in `tests/Server.Tests/SiteTests.cs` and to the tests of `PageAddresses` in `tests/App.Tests/`. No C# code changes.
- [ ] T083 Search `web-client/src`, `docs` and `README.md` for what nothing uses any more (styles of `HowItWorks`, `audioFor`, old texts that say "catalog" or "How it works panel"), and remove it.
- [ ] T084 Run everything once more: web tests, graphics tests, both builds, `dotnet test --solution BrainHarness.slnx`, `app/checks/windows.mjs`. Write the numbers into `SPEC/measurements.md`, compare with T001, and commit.
- [ ] T085 **(user)** Say yes to pushing the branch `010-studio-library-wiki` and opening the pull request, with the numbers of `SPEC/measurements.md`. Merge it.
- [ ] T086 **(user)** Say yes to the tag `v1.1.0` on the merge commit. The tag must be public before the packages (FR-028).
- [ ] T087 **(user)** Say yes to starting the workflow "Deploy web client" from `main`. Then open 5 old links of `TESTS/helpers/version101.js` on the live website: each must lead to the right place.
- [ ] T088 **(user)** Copy the packages and `downloads.json` to the server with the own key (`docs/app.md` § Releasing). Then run `node app/release.mjs --check`.

---

## Dependencies

```text
Setup (T001–T003) → Foundational (T004–T005) → US1 (T006–T017) → US2 (T018–T033)
                                                              └→ US3 (T034–T055)
US2 + US3 → US4 (T056–T074) → US5 (T075–T080) → Polish and release (T081–T088)
```

- **US1** needs only the foundation, and can be published alone.
- **US2** needs US1's pages and header.
- **US3** needs US1's sections. Only T049 needs US2.
- **US4** needs the seven (T053 in particular) and the free side column of US2.
- **US5** needs all of them.
- Version 1.0.1 (`specs/009-sound-kaleidoscope-downloads/tasks.md`, T031 to T035) is still waiting for the user. It can be published before T085 at any time. Once this branch is merged, `main` is 1.1.0, and the tag `v1.0.1` still belongs on commit `687a770`.

Within one file, tasks go one after the other: `Viewer.jsx` (T012, T030, T063), `StudioPage.jsx` (T011, T030, T067), `catalog.js` (T005, T029, T048, T070), `studio.css` (T013, T028, T068), `openGraph.js` (T014, T032).

## Parallel work

- **Setup**: T002 and T003 beside T001.
- **US1**: T006, T007 and T008 together; T014 and T016 beside T009 to T013.
- **US2**: T018, T019 and T020 together; after T021 the six groups of pages T022 to T027 together, beside T028.
- **US3**: T034, T035 and T036 together; after T039 and T040 the seven T041 to T047 together.
- **US4**: T056 to T059 and T061 together; T064 and T065 beside T062 and T063.
- **US5**: T075 and T077 beside T076. **Polish**: T081 and T082 together.

## Implementation strategy

1. **MVP**: Phases 1 to 3. The Library exists and no old link breaks. This is the riskiest promise, so it comes first.
2. Story 2, then 3. After each one the site is whole, and each can be looked at.
3. Story 4 makes it the first page. Measure before (T053) and after (T072).
4. Story 5 and the release, with the user's yes for each step that others can see.

The four assumptions in [spec.md](./spec.md) can still be changed cheaply: A1 before T058, A2 before T004, A3 before T034, A4 before T060.
