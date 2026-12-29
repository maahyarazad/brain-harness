# Tasks: Kaleidoscope and Random for Sync Audio Visual

**Input**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [contracts/](./contracts/)

## Setup

- [x] T001 Measure the video's cycle, mirrors and colours (research R1)
- [x] T002 Prototype the shader against frames of the video

## User Story 1 - Kaleidoscope

- [x] T003 [US1] Add the `ember` palette in `web-client/src/studio/core/palettes.js`
- [x] T004 [US1] Write `looks.js`, `mapping.js`, `renderer.js`, `instance.js`, `create.js` and the shader in `web-client/src/studio/visualizations/kaleidoscope/`
- [x] T005 [US1] Add the `kaleidoscope` module and hide the empty Settings panel in `components/KnobPanel.jsx`

## User Story 2 - Kaleidoscope custom

- [x] T006 [US2] Add `custom.js` with its knobs, presets and Quality

## User Story 3 - Random

- [x] T007 [US3] Let `audioFluid` and `audioDunes` use a shared controller (`ctx.audio`)
- [x] T008 [US3] Write the host and its list in `web-client/src/studio/visualizations/random/`

## Finish

- [x] T009 Add the catalog entries and pictures, and update the catalog tests, README and `docs/adding-a-visualization.md`
- [x] T010 Unit and GPU tests for all three
- [ ] T011 The user judges the likeness (SC-001); tune `looks.js` if needed
- [ ] T012 Speak into a real microphone with the server running, and check Safari on an iPhone (quickstart 4 to 6)
