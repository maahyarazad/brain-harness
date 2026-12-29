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

## R4. How Random changes the visualization

- **Decision**: a host module with a 2D canvas. Each visualization runs on its own canvas and is copied across.
- **Rationale**: a canvas keeps its first context type, and a visualization gives its context back when it ends, so changing on one canvas needs a new canvas element. That is safest away from the page: the visible canvas stays, so full screen and recording are not interrupted, and a fade is possible.
- **Alternatives considered**: remounting the viewer (leaves full screen, ends the microphone); `ctx.requestRestart()` (the microphone would have to survive a teardown).

## R5. One microphone

- **Decision**: a module uses `ctx.audio` when it is given one, else it makes its own controller. Random gives each visualization a view of its one controller, in which `destroy()` does nothing.

## R6. Randomness

- **Decision**: a seeded generator, started from `randomSeed()` on each visit, and from 0 for the catalog picture.
- **Rationale**: modules may not call `Math.random`, and the same order on every visit would not be random.
