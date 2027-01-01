# Contract: the kaleidoscope modules

> **Since 2026-12-31** sounds and music count, not only a voice: [sound-detection.md](../../009-sound-kaleidoscope-downloads/contracts/sound-detection.md). What the kaleidoscope does with the levels is unchanged; read "voice" below as "sound".

1. **Modules**: `kaleidoscope` (no knobs, no presets) and `kaleidoscope-custom` (knobs, presets and Quality). Both offer Microphone (M), Stop (S) and Download data (D). While `inTurn` is on, `kaleidoscope-custom` offers only that setting, the voice settings and Quality.
2. **Instance**: `createKaleidoscopeInstance()` fills missing settings from `DEFAULTS`, so both versions draw the same pixels at their defaults. `update`, `resize` and `reset` also work while paused; `update` and `resize` redraw at once.
   - **The presets in turn** (`turns.js`, FR-022 to FR-024): `turnsOf(presets, defaults)` lists every preset with a look of its own; a look is the defaults with the preset's values, without the voice settings. `createTurns(list)` counts steps: 1,200 for each look, the first 90 of them its fade. While the setting `inTurn` is on, the instance draws the current look in place of the visitor's settings, each with its own palette and turned angle, and reports `{ nowShowing }`. Switching it on, and `reset()`, start with the first look. It never touches the controller.
3. **Renderer**: one full-screen pass. `setScale(s)` below 1 draws into a smaller target and stretches it. Quality High takes four samples per pixel. `opacity` under 1 draws a picture over the one that is there. A fade is two such pictures with one sample each; at quality Low the change is a cut.
4. **Voice**: `step(frames, strengths)` → `{ swell, shift, sparkle }`, all exactly 0 in silence or for sounds that are not voice, and at most `MAX_VOICE` (3).
   - Levels: `audio/levels.js` with a gate of −52 dBFS and smoothing 0.3; then `level^0.65 × strength`, eased over 0.04 s.
   - **Sensitivity** `s` (1 to 3, FR-025 and FR-026), with `k = min(1, s − 1)`: the exponent is `0.65 / s`, the gate `−52 − 4·k` dBFS, and `controller.setVoiceGate(−45 − 10·k)` lets the voice detector hear softer voices. At 1 all of it is as above. The gate must stay over −57 dBFS, or a range without sound would count as more than 0.
   - Picture: swell `min(0.42·swell, 0.75)` (under 1, so the pattern cannot fold over itself), pattern shift `3·shift` radians, sparks `min(0.5·sparkle, 0.8)`, brightness `+min(0.18·shift, 0.3)`.
5. **Slow devices**: `kaleidoscope` has no Quality setting, so its instance runs the quality governor itself and drops to 60 % of the pixels per side. `kaleidoscope-custom` leaves that to the studio's Auto quality.
6. **Without WebGL 2**: `createUnsupported()` (the fluid's), with its message.
