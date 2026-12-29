# Contract: the kaleidoscope modules

1. **Modules**: `kaleidoscope` (no knobs, no presets) and `kaleidoscope-custom` (knobs, presets and Quality). Both offer Microphone (M), Stop (S) and Download data (D).
2. **Instance**: `createKaleidoscopeInstance()` fills missing settings from `DEFAULTS`, so both versions draw the same pixels at their defaults. `update`, `resize` and `reset` also work while paused; `update` and `resize` redraw at once.
3. **Renderer**: one full-screen pass. `setScale(s)` below 1 draws into a smaller target and stretches it. Quality High takes four samples per pixel.
4. **Voice**: `step(frames, strengths)` → `{ swell, shift, sparkle }`, all exactly 0 in silence or for sounds that are not voice.
5. **Slow devices**: `kaleidoscope` has no Quality setting, so its instance runs the quality governor itself and drops to 60 % of the pixels per side. `kaleidoscope-custom` leaves that to the studio's Auto quality.
6. **Without WebGL 2**: `createUnsupported()` (the fluid's), with its message.
