# Contract: the kaleidoscope modules

1. **Modules**: `kaleidoscope` (no knobs, no presets) and `kaleidoscope-custom` (knobs, presets and Quality). Both offer Microphone (M), Stop (S) and Download data (D).
2. **Instance**: `createKaleidoscopeInstance()` fills missing settings from `DEFAULTS`, so both versions draw the same pixels at their defaults. `update`, `resize` and `reset` also work while paused; `update` and `resize` redraw at once.
3. **Renderer**: one full-screen pass. `setScale(s)` below 1 draws into a smaller target and stretches it. Quality High takes four samples per pixel.
4. **Voice**: `step(frames, strengths)` → `{ swell, shift, sparkle }`, all exactly 0 in silence or for sounds that are not voice, and at most `MAX_VOICE` (3).
   - Levels: `audio/levels.js` with a gate of −52 dBFS and smoothing 0.3; then `level^0.65 × strength`, eased over 0.04 s.
   - Picture: swell `min(0.42·swell, 0.75)` (under 1, so the pattern cannot fold over itself), pattern shift `3·shift` radians, sparks `min(0.5·sparkle, 0.8)`, brightness `+min(0.18·shift, 0.3)`.
5. **Slow devices**: `kaleidoscope` has no Quality setting, so its instance runs the quality governor itself and drops to 60 % of the pixels per side. `kaleidoscope-custom` leaves that to the studio's Auto quality.
6. **Without WebGL 2**: `createUnsupported()` (the fluid's), with its message.
