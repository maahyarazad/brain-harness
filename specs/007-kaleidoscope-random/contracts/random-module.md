# Contract: Random

1. **Module**: `audio-random`. No visible knobs, no presets, no Seed.
2. **List**: `random/visuals.js`. `random.test.js` compares it with the catalog's section.
3. **What a visualization gets**: `defaultsOf(module)`, a detached canvas of the visible canvas's size, and a module context whose `audio` is the shared controller seen through a wrapper: `takeFrames()` returns the frames Random took for this step, `report()` counts only for the one showing, and `destroy()`, `setPlaying()`, `reset()` and `endFrame()` do nothing.
4. **What a module must do to join**: take its controller with `ctx.audio ?? createAudioController({ ctx })`, and draw on `render()` into a canvas that keeps its picture (the GPU toolkit's do).
5. **Clock**: playing time, measured between `render()` calls. A gap counts for at most 1 s, and pausing starts a new measurement.
6. **Catalog picture**: with the hidden `demo` value, all of them side by side.
