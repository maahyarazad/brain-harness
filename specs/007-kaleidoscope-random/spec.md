# Feature Specification: Kaleidoscope and Random for Sync Audio Visual

**Feature Branch**: `007-kaleidoscope-random`

**Created**: 2026-12-29

**Status**: Built, awaiting the user's judgement of the likeness (SC-001)

**Input**: "I've added a file on the root named kaleidoscope_sample.mp4. Add a new section to Sync Audio Visual and name it Kaleidoscope: one default version like the video, and another version where the user can change the parameters. Also add another section named Random: it switches randomly between the available visuals every 3–5 minutes, and the user cannot change the preset in this mode; the default settings are chosen for each visual."

## Clarifications

### Session 2026-12-29

- Q: Ship the video's footage for an exact match? → A: No. Create a similar kaleidoscope in code.
- Q: What does the voice do? → A: It changes the kaleidoscope slightly.
- Q: What does Random choose from? → A: The fluid, the dunes and the Kaleidoscope.
- Q: What is a "section"? → A: A card inside Sync Audio Visual.

## User Scenarios & Testing

### User Story 1 - Watch the kaleidoscope (Priority: P1)

A visitor opens Kaleidoscope and sees a moving picture that resembles the sample video. If they turn the microphone on, their voice changes it slightly.

**Independent Test**: Open `/studio/kaleidoscope`, compare it with the video, then speak.

**Acceptance Scenarios**:

1. **Given** no microphone, **When** it plays, **Then** it repeats a 9-second cycle with no jump, and there are no settings or presets.
2. **Given** the microphone is on, **When** the visitor speaks, **Then** the centre swells, the pattern shifts or sparks appear; **When** they stop, **Then** it eases back to the silent cycle.
3. **Given** a browser without WebGL 2, **When** it opens, **Then** a message explains why there is no picture.

### User Story 2 - Change the kaleidoscope (Priority: P2)

A visitor opens Kaleidoscope custom, which starts as the same picture, and changes its mirrors, motion, colours and voice response, or picks a preset.

**Independent Test**: Open `/studio/kaleidoscope-custom` and change each setting.

**Acceptance Scenarios**:

1. **Given** the defaults, **Then** the picture is the same as Kaleidoscope's.
2. **Given** any setting is changed, playing or paused, **Then** the picture changes at once.

### User Story 3 - Let them take turns (Priority: P2)

A visitor opens Random and leaves it running. Every 3 to 5 minutes the visualization changes.

**Independent Test**: Unit tests with a fake clock; or leave `/studio/audio-random` open for ten minutes.

**Acceptance Scenarios**:

1. **Given** Random is playing, **Then** each visualization stays 3 to 5 minutes, chosen at random, and none follows itself.
2. **Given** the microphone is on, or the picture is full screen or being recorded, **When** the visualization changes, **Then** that carries on.
3. **Given** Random is open, **Then** no settings or presets are offered, and each visualization runs with its own defaults.

### Edge Cases

- Paused, or in a hidden tab: the time does not count towards the change.
- A visualization that cannot start on this device is skipped. If only one runs, it stays. If none does, there is a message.
- A lost graphics context: the same visualization starts again and its time goes on.
- A slow device: the change is a cut, not a fade, and the Kaleidoscope draws fewer pixels.

## Requirements

- **FR-001**: Sync Audio Visual MUST list Kaleidoscope, Kaleidoscope custom and Random after the fluid and the dunes.
- **FR-002**: The Kaleidoscope MUST be drawn in code. No part of the video may be shipped or committed.
- **FR-003**: It MUST follow the video's composition, colours and 9-second cycle, without the video's hard cut.
- **FR-004**: The Kaleidoscope MUST have no settings and no presets.
- **FR-005**: Only voice may change it, slightly, and silence MUST leave the cycle untouched.
- **FR-006**: Kaleidoscope custom MUST start at the default version's values and offer mirror, pattern, colour and voice settings.
- **FR-007**: Random MUST change after a random 3 to 5 minutes of playing time, and MUST NOT show the same visualization twice in a row.
- **FR-008**: Random MUST use each visualization's default settings, offer no settings or presets, and show the current one's name.
- **FR-009**: Random MUST choose from the fluid, the dunes and the Kaleidoscope. A test MUST fail when the section gains a visualization that Random does not know.
- **FR-010**: One microphone session, full screen and recording MUST survive a change.

## Success Criteria

- **SC-001**: The user accepts the side-by-side pictures as similar to the video.
- **SC-002**: Both kaleidoscopes run at 60 fps in the page on an integrated graphics chip.
- **SC-003**: The unit, GPU and catalog-wide contract tests pass.
