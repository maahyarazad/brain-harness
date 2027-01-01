# Feature Specification: Kaleidoscope and Random for Sync Audio Visual

**Feature Branch**: `007-kaleidoscope-random`

**Created**: 2026-12-29

**Status**: Stories 1 to 3 built, awaiting the user's judgement of the likeness (SC-001). Stories 4 and 5 (the dunes) built, awaiting the user's judgement (SC-005). Story 6 (a more sensitive Kaleidoscope) built, awaiting the user's try with a real microphone (SC-006). Story 7 (each range of sound moves its own sand) and Story 8 (presets and settings in a sliding panel on phones) built, awaiting the user's try with a real microphone (SC-007) and on a real phone (SC-008). Stories 9 and 10 (the presets in turn, and more sensitivity) built on 2026-12-31, awaiting the user's try (SC-009, SC-010)

**Input**: "I've added a file on the root named kaleidoscope_sample.mp4. Add a new section to Sync Audio Visual and name it Kaleidoscope: one default version like the video, and another version where the user can change the parameters. Also add another section named Random: it switches randomly between the available visuals every 3–5 minutes, and the user cannot change the preset in this mode; the default settings are chosen for each visual."

## Clarifications

### Session 2026-12-29

- Q: Ship the video's footage for an exact match? → A: No. Create a similar kaleidoscope in code.
- Q: What does the voice do? → A: It changes the kaleidoscope slightly.
- Q: What does Random choose from? → A: The fluid, the dunes and the Kaleidoscope.
- Q: What is a "section"? → A: A card inside Sync Audio Visual.

- Q (added by the user after the build): How should the audio-reactive dunes behave? → A: "The dunes itself should not bounce. Dunes are the background landscape and the particles are reactive to the sound, and the landscape move is steady. Remove the flashy colors; the dune colors should be always dark."

- Q (added by the user after the build): How strongly should the Kaleidoscope react? → A: "Allow the Kaleidoscope to be more sensitive to the sound." This replaces "slightly" above.

### Session 2026-12-31

- Q (added by the user): What else should Kaleidoscope custom do? → A: "Add a preset to Kaleidoscope custom, and in this new preset it changes between the current presets, and also increase the sensitivity to the sound frequencies."

Assumed, because the request does not say it: each preset stays 20 seconds; the order is that of the list; the higher sensitivity belongs to the new preset and to a new setting, so that Kaleidoscope and the other presets stay as they are; and it still reacts to voice only (FR-005).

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

### User Story 4 - A steady landscape with dust that reacts (Priority: P1)

A visitor opens Audio-reactive dunes. The landscape glides past at one steady speed, like a background. Only the dust reacts when they speak. This replaces the flight and swell rules of `specs/006-sync-audio-visual` (Story 8, FR-042).

**Independent Test**: Run the dunes twice from the same seed, once silent and once with a loud voice. The terrain is pixel for pixel the same at every step; the dust is not.

**Acceptance Scenarios**:

1. **Given** any sound or none, **Then** the landscape's speed, height, shape and the camera's height never change, and the view does not bob over the dunes.
2. **Given** the microphone is on, **When** the visitor speaks, **Then** the dust reacts. *(How it reacts is now Story 7; it was one lift for all the dust and a puff per syllable.)*
3. **Given** the visitor stops, **Then** the dust settles.

### User Story 5 - Always dark dunes (Priority: P2)

The sand and the sky are always dark, whatever palette is chosen, and the voice does not change their colours.

**Independent Test**: Draw the dunes with each palette offered, silent and loud, and measure the brightness of the sky and the terrain.

**Acceptance Scenarios**:

1. **Given** any palette on offer, **Then** no sky or terrain pixel is brighter than 70 of 255 (luma), and no vivid palette is offered.
2. **Given** a voice of any brightness, **Then** the colours do not shift.
3. **Given** an old link or saved item with a palette that is no longer offered, **Then** it opens with the default palette and the studio's usual notice.

### User Story 6 - A kaleidoscope that clearly follows the voice (Priority: P1)

A visitor speaks at a normal level and sees the Kaleidoscope answer clearly and at once; soft speech moves it too. This applies to Kaleidoscope, to Kaleidoscope custom at its defaults, and to the Kaleidoscope inside Random.

**Independent Test**: Give the old and the new version the same voice frames and compare how far each picture moves from the silent one.

**Acceptance Scenarios**:

1. **Given** normal speech, **Then** the picture changes at least twice as much as before.
2. **Given** soft speech that did nothing before (−48 dBFS), **Then** the picture changes.
3. **Given** a syllable starts, **Then** the change reaches 60 % of its size within 0.1 s.
4. **Given** silence, or sound that is not voice, **Then** the picture is exactly the silent cycle.
5. **Given** any voice and any strength setting, **Then** the pattern does not fold over itself, and the voice brightens it by 30 % at most.

### User Story 7 - Each range of sound moves its own sand (Priority: P1)

The sand never bounces all together. Bass bounces only a few big grains in the closest sand in view: 1,000 of the 110,000. Middle sounds move the medium grains at a middle distance. Treble moves the small grains far away.

**Independent Test**: From the same seed, give the dunes only bass, only middle or only treble, and compare where each grain is with a silent run.

**Acceptance Scenarios**:

1. **Given** only bass, **Then** only the 1,000 bass grains of 110,000 bounce, in the closest sand in view, and no other grain moves.
2. **Given** only middle sounds, **Then** only grains at a middle distance move. **Given** only treble, **Then** only far grains move.
3. **Given** any sound, **Then** the grains of a group are not in step: at any moment some rise while others fall.
4. **Given** a syllable starts, **Then** the grains of its range answer within 0.1 s. **Given** silence, **Then** the sand settles.

### User Story 8 - Presets and settings slide up on a phone (Priority: P1)

On a phone, a visitor taps "Presets and settings" under the picture. A panel slides up from the bottom of the screen with both, while the picture stays in view above it, so every change is seen at once. This applies to every visualization in the studio, not only to Sync Audio Visual. The share buttons are taller and easier to tap.

**Independent Test**: At 390 × 844, open a visualization, open the panel, change a setting and watch the picture, then close the panel. At 1280 × 800, nothing has changed.

**Acceptance Scenarios**:

1. **Given** a screen up to 720 px wide, **Then** Presets and Settings are not on the page itself but in the panel, which starts closed.
2. **Given** the panel is open, **Then** the picture is visible above it, keeps playing and answers each change at once.
3. **Given** the panel is open, **When** the visitor taps Close, swipes its top bar down or presses Escape, **Then** it slides away and focus returns to the button that opened it.
4. **Given** a visualization with no presets and no settings (Kaleidoscope, Random), **Then** there is no button and no panel.
5. **Given** a wider screen, **Then** Presets and Settings stay beside or below the picture as before.
6. **Given** a phone, **Then** Copy link, Download image, Export settings and Record video are each at least 65.5 px high.

### User Story 9 - The presets in turn (Priority: P1)

A visitor of Kaleidoscope custom chooses the new preset "All in turn" and leaves it running. Every 20 seconds the picture fades into the next preset: Original, Snowflake, Mandala, Neon, Carpet, and then from the start again.

**Independent Test**: Choose "All in turn" and watch for two minutes. Each of the five looks comes once, and a microphone that is on stays on.

**Acceptance Scenarios**:

1. **Given** "All in turn" is chosen, **Then** each look stays 20 seconds of playing time and fades into the next within 1.5 seconds, and the name of the one showing is under the picture.
2. **Given** a look is showing, **Then** it is the picture that its own preset gives. "Loud voice" takes no turn, because without a voice it looks exactly like Original.
3. **Given** the microphone is on, or the picture is full screen or being recorded, **When** the look changes, **Then** that carries on.
4. **Given** the looks take turns, **Then** the settings that the presets decide are not offered, and the voice settings are. **When** the visitor switches "Change between the presets" off, **Then** the picture follows the visitor's own settings again.
5. **Given** any other preset, an old link or a saved item, **Then** it opens as before.

### User Story 10 - More sensitive to each range of sound (Priority: P1)

With "All in turn", low, middle and bright sounds each move the picture clearly, soft speech too, and louder still moves it more. A new setting, Sensitivity, gives the same to the visitor's own kaleidoscope.

**Independent Test**: Give the picture the same voice at Sensitivity 1 and with the preset's values, at several levels, and compare how far each part moves.

**Acceptance Scenarios**:

1. **Given** a voice at a middling level, **Then** with the preset each of the three ranges moves its part at least 1.9 times as much as at the defaults, and at a low level at least 2.3 times.
2. **Given** a voice that gets louder, **Then** the picture moves more at each step, and reaches its limits only at the loudest.
3. **Given** a voice at −50 dBFS, which the voice detector ignores today, **Then** with the preset the picture moves.
4. **Given** silence, a hum or hiss, at any sensitivity, **Then** the picture is exactly the silent one.
5. **Given** Sensitivity 1, the default, **Then** nothing is different from before, in any visualization.

### Edge Cases

- The looks take turns and the picture is paused, or the tab hidden: the time does not count.
- The looks take turns on a slow device (quality Low): the change is a cut, not a fade.
- Choosing a preset ends the microphone, as it always did: the studio starts the visualization anew. Switching "Change between the presets" on does not.
- Paused, or in a hidden tab: the time does not count towards the change.
- A visualization that cannot start on this device is skipped. If only one runs, it stays. If none does, there is a message.
- A lost graphics context: the same visualization starts again and its time goes on.
- A slow device: the change is a cut, not a fade, and the Kaleidoscope draws fewer pixels.

## Requirements

- **FR-001**: Sync Audio Visual MUST list Kaleidoscope, Kaleidoscope custom and Random after the fluid and the dunes. *(Replaced on 2027-01-01 by FR-012 and FR-020 of `specs/010-studio-library-wiki/spec.md`: the Studio has eleven.)*
- **FR-002**: The Kaleidoscope MUST be drawn in code. No part of the video may be shipped or committed.
- **FR-003**: It MUST follow the video's composition, colours and 9-second cycle, without the video's hard cut.
- **FR-004**: The Kaleidoscope MUST have no settings and no presets.
- **FR-005**: Only voice may change it, and silence MUST leave the cycle untouched. *(Was "slightly"; see FR-015.)* *(Replaced on 2026-12-31 by FR-001 of `specs/009-sound-kaleidoscope-downloads/spec.md`: sounds and music count, not only a voice.)*
- **FR-006**: Kaleidoscope custom MUST start at the default version's values and offer mirror, pattern, colour and voice settings.
- **FR-007**: Random MUST change after a random 3 to 5 minutes of playing time, and MUST NOT show the same visualization twice in a row.
- **FR-008**: Random MUST use each visualization's default settings, offer no settings or presets, and show the current one's name.
- **FR-009**: Random MUST choose from the fluid, the dunes and the Kaleidoscope. A test MUST fail when the section gains a visualization that Random does not know. *(Replaced on 2027-01-01 by FR-019 of `specs/010-studio-library-wiki/spec.md`: it chooses from ten.)*
- **FR-010**: One microphone session, full screen and recording MUST survive a change.

- **FR-011**: The dunes' landscape MUST move at one constant speed. Sound MUST NOT change its speed, height, shape or colour.
- **FR-012**: The camera MUST keep one height, above the highest possible sand, and the dunes' shape MUST NOT drift.
- **FR-013**: Only the dust MUST react to the voice: movement by range of sound (FR-016), sparkle (bright sounds) and the left-to-right spectrum. *(Was one lift for all the dust and a puff per syllable.)* *(Replaced on 2026-12-31 by FR-001 of `specs/009-sound-kaleidoscope-downloads/spec.md`: sounds and music count, not only a voice.)*
- **FR-014**: The sky and the terrain MUST stay at or under a luma of 70 of 255 with every palette offered. The dunes MUST offer dark palettes only, with "Dusk" still the default.
- **FR-015**: The Kaleidoscope MUST answer the voice more strongly, sooner and from a lower level than its first version, as Story 6 measures. Kaleidoscope MUST still have no settings, and Kaleidoscope custom MUST still open as the same picture.
- **FR-016**: Bass MUST move only the bass grains, which are bigger and placed in the closest sand in view; middle sounds MUST move only grains at a middle distance, and treble only far grains. A grain crossing from one distance to the next MUST change over smoothly, without a jump.
- **FR-017**: There MUST be 1,000 bass grains when there are 110,000, and the same share (1 in 110) on smaller screens.
- **FR-018**: Each grain MUST bounce at its own moment and to its own height. Nothing may lift all the grains together.
- **FR-019**: On screens up to 720 px wide, Presets and Settings MUST be in a panel that slides up from the bottom, closed at first, and MUST NOT cover the picture while open in portrait.
- **FR-020**: While closed, the panel's controls MUST NOT be reachable by keyboard or screen reader. With reduced motion, the panel MUST open and close without sliding.
- **FR-021**: On those screens, every share button MUST be at least 65.5 px high, also while recording.
- **FR-022**: Kaleidoscope custom MUST have a preset "All in turn" that shows every other preset with a look of its own, in the order of the list, 20 seconds each. A preset added later MUST take its turn without another change.
- **FR-023**: Each look MUST be drawn with exactly its preset's values. The change MUST be a fade without a jump, and MUST NOT interrupt the microphone, full screen or a recording.
- **FR-024**: While the looks take turns, only the settings that still act MUST be offered.
- **FR-025**: Kaleidoscope custom MUST have the setting Sensitivity, from 1 (as before) to 3. "All in turn" MUST use a higher one, with strengths that reach the limits of the picture only at full level.
- **FR-026**: Above 1, Sensitivity MUST also let softer voices count, down to −55 dBFS instead of −45. The other rules of the voice detector MUST stay, and so MUST its limit for every other visualization. *(Replaced on 2026-12-31 by FR-001 of `specs/009-sound-kaleidoscope-downloads/spec.md`: sounds and music count, not only a voice; the lower limit of −55 dBFS stays.)*

## Success Criteria

- **SC-001**: The user accepts the side-by-side pictures as similar to the video.
- **SC-002**: Both kaleidoscopes run at 60 fps in the page on an integrated graphics chip.
- **SC-003**: The unit, GPU and catalog-wide contract tests pass.
- **SC-004**: With the same seed, the terrain pass gives identical bytes for a silent run and a loud run at every step compared.
- **SC-005**: The user accepts the dunes as steady and dark.
- **SC-006**: The user, speaking into a real microphone, finds the Kaleidoscope sensitive enough.
- **SC-007**: The user, speaking into a real microphone, sees bass, middle and treble move different sand, and no bounce of all the sand together.
- **SC-008**: On a real phone, the user can choose a preset and change a setting while watching the picture.
- **SC-009**: The user leaves "All in turn" running and accepts the order, the length and the fades. It keeps 60 fps in the page on an integrated graphics chip, also during a fade.
- **SC-010**: The user, speaking softly and normally into a real microphone, finds "All in turn" sensitive enough.
