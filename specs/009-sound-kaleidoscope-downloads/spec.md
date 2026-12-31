# Feature Specification: Sounds and music in Sync Audio Visual, one Kaleidoscope, and the app's downloads

**Feature Branch**: `009-sound-kaleidoscope-downloads`

**Created**: 2026-12-31

**Status**: Built: Stories 1 and 2, and the documents and the version of Story 3. Open, all with the user: the recording and the try with a real microphone (T003, T017, T030), and publishing (T031 to T035)

**Input**, in the user's words:

- "remove the Kaleidoscope section and rename the Kaleidoscope custom to Kaleidoscope", and "Get the app […] should show the download links I have put them in /var/www/brain-harness/downloads"
- "add the Audio issue fix in this branch as well we decided to go with the FFTW […] the Audio is dropping or something as I am testing the installed production windows application it is not picking up the sounds properly"
- "Music: it should move the pictures. The spec should change and should be the sounds and music only in the Sync Audio Visual"

## Clarifications

### Session 2026-12-31

- Q: Should music move the pictures too? → A: **Yes: sounds and music**, only in the section Sync Audio Visual. This replaces "voice only" of features 006 and 007.
- Q: With or without FFTW? → A: **With FFTW**, so the source of each published version is offered under the GPL.

Assumed, because nobody said otherwise:

- "Kaleidoscope -" means the plain name "Kaleidoscope". "← Catalog" was part of the copied page and works as it should.
- Version 1.0.0 is not offered, because it has the sound problem. 1.0.1 is the first published version.
- Only Windows is offered now. There is no Android package signed with the user's key yet; it can follow later without a change to the website.

## User Scenarios & Testing

### User Story 1 - Sounds and music move the pictures (Priority: P1)

A visitor of the website or the app opens a visualization of Sync Audio Visual, presses Microphone and plays music, sings, speaks or claps. The picture moves for as long as the sound goes on. The room's own steady noise does not move it.

**Why this priority**: It is the fault the user met in the installed app. Without it, the other two stories publish a broken version.

**Independent Test**: Play a song for 30 seconds beside the microphone. The picture moves from beginning to end, and rests within 2 seconds after the song.

**Acceptance Scenarios**:

1. **Given** the microphone is on, **When** music plays for 30 s, **Then** the picture moves for as long as the music sounds, and does not stop after 2 s as it does now.
2. **Given** the same, **When** someone holds a note for 8 s or sings without a pause, **Then** the picture moves all that time.
3. **Given** the same, **When** someone speaks, or claps once, **Then** the picture answers each time.
4. **Given** a room with steady noise (hiss, a fan, hum, low rumble), **When** nothing else sounds, **Then** the picture rests.
5. **Given** steady low rumble at −28 dBFS, **When** someone speaks or plays music as loud as that, **Then** the picture moves with it, and the rumble adds nothing.
6. **Given** a fan is switched on while listening, **When** 15 s have passed, **Then** it counts as background and the picture rests again.
7. **Given** the installed Windows app and a real microphone, **When** scenarios 1 to 4 are tried, **Then** they hold there too.
8. **Given** any visualization outside Sync Audio Visual, **When** it is opened, **Then** it has no microphone button and works as before.

---

### User Story 2 - One Kaleidoscope (Priority: P2)

The catalog has one Kaleidoscope, the one with settings.

**Why this priority**: Small, independent of the sound, and visible to everyone. It should be in the first published app.

**Independent Test**: Open the catalog: Sync Audio Visual has four cards, one of them "Kaleidoscope", with Presets and Settings. Open `/studio/kaleidoscope`: the same visualization opens.

**Acceptance Scenarios**:

1. **Given** the catalog, **When** it opens, **Then** the section shows the fluid, the dunes, Kaleidoscope and Random, and nothing is called "Kaleidoscope custom".
2. **Given** a link, a saved visualization or an exported file of either old kaleidoscope, **When** it is opened, **Then** Kaleidoscope opens with its settings.
3. **Given** Random, **When** it runs, **Then** the kaleidoscope still takes its turn.

---

### User Story 3 - Downloads of the app (Priority: P3)

A visitor opens "Get the app" and downloads the Windows app, version 1.0.1.

**Why this priority**: It needs Stories 1 and 2 inside the packages.

**Independent Test**: Open the live page `/studio?view=apps` on another computer, download the installer, install it, and try Story 1 in it.

**Acceptance Scenarios**:

1. **Given** the packages and their list are on the server, **When** a visitor opens "Get the app", **Then** Windows shows an installer and a ZIP of version 1.0.1, each with its size and SHA-256, instead of "The apps can't be downloaded yet."
2. **Given** a downloaded file, **When** its SHA-256 is compared, **Then** it is the one on the page.
3. **Given** version 1.0.0 is installed, **When** the new installer runs, **Then** it updates the app and keeps the saved visualizations.
4. **Given** the page's link to the source, **When** it is followed, **Then** the exact source of 1.0.1 is there under the tag `v1.0.1`.

### Edge Cases

- The music plays already when the microphone starts: the picture may need up to a few seconds until the first quieter moment, then it follows.
- A sound that does not change at all for about 10 s (a test tone, a drone) becomes background. That is the price for ignoring fans.
- The microphone starts with silent blocks: they do not count as the room's background.
- Pause and resume, or another microphone: the background is learned again within a few seconds.
- Nobody has recorded anything for Download data: as before.

## Requirements

### Functional Requirements

**Sound**

- **FR-001**: Every visualization of Sync Audio Visual MUST respond to any sound that stands out from the room's background: music, singing, speech, instruments and short sounds. *(Replaces FR-021's detector and FR-042 "voice only" in 006, and FR-005 in 007.)*
- **FR-002**: Only Sync Audio Visual MUST use sound. No other visualization changes.
- **FR-003**: The background MUST be learned separately for each range of sound, so that noise in one range cannot hide a sound in another.
- **FR-004**: A sound that keeps changing MUST go on counting for as long as it lasts. A sound that has been steady for about 10 s MUST become background.
- **FR-005**: The levels that move the pictures MUST be measured above the background, so that steady rumble does not push the bass.
- **FR-006**: Kaleidoscope's Sensitivity MUST still let softer sounds count, from −45 down to −55 dBFS (007 FR-026).
- **FR-007**: Download data MUST still hold the measured levels as they are, and MUST also say which frames counted as sound.
- **FR-008**: The texts of the four visualizations, their panel and the README MUST say "sounds and music" where they now say that only a voice counts. The website's texts MUST still say that the sound goes to the server, and the app's that it stays on the device.
- **FR-009**: The website and the apps MUST keep one shared detector.

**Kaleidoscope**

- **FR-010**: The catalog MUST have one entry named "Kaleidoscope", with the settings and presets of today's Kaleidoscope custom.
- **FR-011**: Its id MUST stay `kaleidoscope-custom`. The id `kaleidoscope` MUST lead to it in addresses, share links, saved visualizations and imported files.
- **FR-012**: Random MUST keep its kaleidoscope, which adapts by itself to slow devices.

**Downloads**

- **FR-013**: The apps MUST get version 1.0.1 (Android number 2), built with FFTW from the tagged source.
- **FR-014**: The website MUST offer only files that are on the server: the list is copied after the packages. 1.0.0 MUST NOT be in the list.
- **FR-015**: Pushing, tagging, deploying, installing and copying to the server MUST each wait for the user's yes, or be done by the user.

## Success Criteria

- **SC-001**: With 30 s of music at −25 dBFS, sound is detected in every 5-second part, and in at least 95% of the frames of a held note of 8 s and of singing without pauses. *(Today: 0% after the first 5 seconds.)*
- **SC-002**: With steady noise only (white, pink, rumble, a fan with hum; −50 and −30 dBFS), sound is detected in 0 frames of 40 s.
- **SC-003**: A fan switched on is background after at most 15 s.
- **SC-004**: In the installed Windows app with the user's microphone, the user confirms scenarios 1 to 4 of Story 1.
- **SC-005**: The live page offers two Windows files, and `node app/release.mjs --check` finds both complete and unchanged.
- **SC-006**: All automated tests pass, except those that asserted "voice only", which change with it.

## Assumptions

- FFTW and the analysis are not at fault: the installed 1.0.0 gives the right spectra, 86 a second, none lost ([research.md](./research.md) R1). Whether Windows' microphone path loses anything is settled by the user's recording (task T003).
- The server does not change: detection runs in the page.
