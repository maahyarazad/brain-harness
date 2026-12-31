# Research: Kaleidoscope and Random

## R1. What the video contains

Measured from `kaleidoscope_sample.mp4` (754 × 1326, 30 fps, 30.3 s):

- It repeats every 270 frames (9.0 s), with one hard cut per cycle, at 1.87 s, 10.9 s, 19.9 s and 28.9 s.
- The motion does not follow the soundtrack (correlation between −0.03 and 0.03 at every lag tried).
- The mirrors, in picture widths from the centre, are at x = 0 and ±0.5 and y = 0 and ±0.70. Rosettes sit on the side mirrors at y = ±0.53.

## R2. Drawing it

- **Decision**: signed-distance shapes in one mirrored cell, driven by 13 looks (`looks.js`), each a list of 20 numbers, blended over the cycle.
- **Rationale**: it ships no footage, scales to any screen, gives the custom version its settings, and each look can be tuned by eye against a video frame.
- **Alternatives considered**: playing a clip (rejected by the user); a generic fractal kaleidoscope (does not resemble the video's diamond and rosettes).

The shader works out a *tone*, a position on a palette, so any palette can recolour it.

## R3. The voice

- **Decision**: `audio/levels.js`, as the fluid and the dunes use, then low → swell, middle → pattern shift, bright → sparks, each eased over 0.12 s and exactly 0 in silence.
- **Alternatives considered**: changing the playback speed; the user asked for a slight change of the kaleidoscope itself.
- **Revised (FR-015)**: the user then asked for more sensitivity. Lower gate (−52 dBFS), quicker easing (0.04 s), a curve that lifts middling levels, and stronger effects; the numbers are in the contract, §4.
- **Measured**: `imageDiff` from the silent picture after 40 steps in the GPU tests. First version: 8.02 for a full voice, 3.83 for a middling one (0.6 after a second at 0.9). The test requires at least twice that. With syllable-like speech on a graphics card the average difference went from 9.5 to 17.2, and from frame to frame from 1.3 to 2.3 (silent: 1.1).
- **Corrected on 2026-12-31 (FR-026)**: the gate of −52 dBFS never had an effect with a real microphone. The voice detector (`audio/features.js`) comes before it and ignores a voice under −45 dBFS: at −44 the picture moved, at −46 it did not. The −48 dBFS of Story 6 was tested with made-up frames, which skip the detector. Its gate can now be set by a visualization for itself; Kaleidoscope custom does, with Sensitivity over 1. Kaleidoscope and Random still use −45.
- **Strength is not sensitivity**: strengths of 3 reach the shader's limits at 0.6 of a peak of 0.9, and above that the picture only switches on and off. "All in turn" bends the curve instead (Sensitivity 2) and has strengths that reach the limits at full level. After a second at 0.9 it answers a level of 0.5 with 2.4 to 2.7 times the values of the defaults, and 0.6 with 2.0 to 2.3 times.
- **Checked with the real path** (a fake microphone in Chromium, the C# server's `/fft`, the built website): a made-up voice at −50 dBFS gives a middle level of 0.71 with "All in turn" and 0 with Original; a room at −72 dBFS gives 0 with "All in turn". So soft a voice has too little below 250 Hz and above 4 kHz to move the other two parts.

## R4. How Random changes the visualization

- **Decision**: a host module with a 2D canvas. Each visualization runs on its own canvas and is copied across.
- **Rationale**: a canvas keeps its first context type, and a visualization gives its context back when it ends, so changing on one canvas needs a new canvas element. That is safest away from the page: the visible canvas stays, so full screen and recording are not interrupted, and a fade is possible.
- **Alternatives considered**: remounting the viewer (leaves full screen, ends the microphone); `ctx.requestRestart()` (the microphone would have to survive a teardown).

## R5. One microphone

- **Decision**: a module uses `ctx.audio` when it is given one, else it makes its own controller. Random gives each visualization a view of its one controller, in which `destroy()` does nothing.

## R6. Randomness

- **Decision**: a seeded generator, started from `randomSeed()` on each visit, and from 0 for the catalog picture.
- **Rationale**: modules may not call `Math.random`, and the same order on every visit would not be random.

## R7. Which sand each range of sound moves

- **Measured before the change** (seed 1, silent, 1920 × 1080, 110,000 grains): grains in view nearer than 8 units / 8 to 16 / beyond 16 were 28,376 / 21,789 / 13,352 after 120 steps, 42,552 / 6,048 / 14,057 after 600 and 1,209 / 43,238 / 22,287 after 6,000. On a phone (1170 × 1560) there were moments with none nearer than 8. A loud voice raised all of them together.
- **Decision**: bass grains by index (one in 110), placed in the closest of 8 random places in view; the other grains by distance, middle from 6 to 16 units and far beyond that. Every grain takes its hop's height and timing from its seed and its age.
- **Measured after**: about 700 of the 1,000 bass grains are in view and not behind a dune. Exactly the grains `grainHop` names move, and the particles' positions no longer depend on sound.
- **Alternatives considered**: bass grains by distance (their number would swing with the dunes); a stored size for each grain (size on screen comes from distance already, and the bass grains only need their index); keeping the puff per syllable (it lifts all the near sand together).

## R8. How the presets take turns

- **Decision**: inside the instance, switched on by a setting. A fade draws the leaving look and the new one over it.
- **Rationale**: a preset in the studio is a set of values, and choosing one starts a new instance on a new canvas, which ends the microphone. Mirrors (4, 6, 8, 12) and palettes have nothing in between, so blending the numbers would jump.
- **Measured** (Intel UHD Graphics, 1920 × 1080): 60 fps, also during the fades, with one frame of 50 ms in three of them. From frame to frame a fade changes the picture by at most 2.43, ordinary motion by 2.26 (`imageDiff`, GPU tests). Going from four samples to one at quality High changes 0.3 of 255, less than one frame of motion.
- **Alternatives considered**: the animated sweep (it changes the settings themselves, in hard steps); Random's host (a graphics context for each look).
