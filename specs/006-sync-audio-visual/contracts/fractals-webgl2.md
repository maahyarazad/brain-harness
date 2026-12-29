# Contract: the fractals on the graphics card (WebGL 2)

**Implements**: the request of 2026-12-13, "move Fractals to webgl as well and write the glsl file for them" · **Code**: `web-client/src/studio/visualizations/{mandelbrot,julia,lsystem,chaosGame,barnsley}/`, `_shared/staticGpu.js`, `_shared/ifs/` · **Builds on**: [gpu-toolkit-webgl2.md](gpu-toolkit-webgl2.md), [specs/005-…/contracts/gpu-toolkit.md](../../005-navier-stokes-fluid-performance/contracts/gpu-toolkit.md)

Added on 2026-12-13. Until then, feature 005 kept the five fractals drawing on the processor. This request overrides that. Each fractal now draws with GLSL ES 3.00 shaders when the device has what it needs. Otherwise it uses the processor path. The processor path's code is unchanged, so its pictures, share links, saved versions and tests are as before (FR-030). The two paths share their settings, views, knobs and interaction.

| Fractal | GPU path needs | Shaders | What moves to the graphics card |
|---|---|---|---|
| Mandelbrot, Julia | `webgl2` | `mandelbrot/shaders/escape.frag.glsl`, `present.frag.glsl` | every pixel's iteration and its color |
| Chaos game | `webgl2`, `floatTarget`, `floatBlend` | `chaosGame/shaders/step.frag.glsl`, `_shared/ifs/shaders/*` | the random walk, the counting and the colors |
| Barnsley fern | `webgl2`, `floatTarget`, `floatBlend` | `barnsley/shaders/step.frag.glsl`, `_shared/ifs/shaders/*` | the random walk, the counting and the colors |
| L-system | `webgl2` | `lsystem/shaders/segment.vert.glsl`, `segment.frag.glsl` | the drawing of the segments |

## 1. Mandelbrot and Julia (`mandelbrot/escapeView.js`, `escapeGpu.js`, `escapeCpu.js`, `orbit.js`)

### What stays the same

`escapeView.js` keeps everything both paths share: the view and its limits, pointer, wheel, pinch and keys, Shift+click, the version counter, and the three steps that keep the canvas from ever showing two views at once (research R14):
1. Every view change draws the last picture mapped onto the new view, in one draw.
2. A quarter-resolution pass replaces it.
3. A full-resolution pass, started once the view has been still for `SETTLE_MS`, replaces that.

`isBusy`, the sweep step and the notices are also shared.

The passes and pictures come from one of two parts with the same four functions:
- `runPass(pass, onChunk)` returns `{ promise, cancel }`.
- `keep(picture, full)` returns a screen source.
- `show(best, view)`.
- `destroy()`.

`escapeCpu.js` is the old code, moved: the kernel in the worker pool, the colors in the page, `drawImage`. `escapeView.test.js` passes unchanged. `escapeView.js` opens the GPU with `need: ["webgl2"]` and picks the part. A GPU instance has `path: "gpu"`, so a restart gets a fresh canvas.

### Perturbation (`escape.frag.glsl`, `orbit.js`)

A 32-bit float has about 7 significant digits. The kernel uses doubles and zooms to `MAX_ZOOM` = 10¹³. Plain float arithmetic gets most pixels wrong by 10⁸ (`escapeOrbit.test.js` checks this). So the shader iterates each pixel's difference from a reference orbit:
- **Reference** (`chooseReference`): among a 9 × 9 grid of the pass's samples and its center, nearest the center first, the sample whose orbit lasts longest. The first one that never escapes ends the search. For the Mandelbrot set, the main cardioid and the period-2 bulb count as never escaping.
- **Orbits** (`referenceOrbit`): iterated in doubles and stored as float32 pairs. Each is cut at the first point with |Z|² > `ORBIT_BAIL` (10⁶), a point it keeps.
  - Orbit A starts at the reference: from 0 with c = the reference for the Mandelbrot set, from the reference with the fixed c for Julia.
  - Orbit B starts at 0. It is the same orbit as A for the Mandelbrot set, and the critical orbit for Julia.
  - Both go in one `rgba32f` *sampled* texture (toolkit §7), with A in `.xy` and B in `.zw`, 1024 points per row. A sampled float texture needs WebGL 2 only, so these two fractals need no float-rendering extension.
- **Iteration**: `z = Z + dz`, `dz' = (2Z + dz)·dz + dc`. For the Mandelbrot set dz₀ = 0 and dc = the offset. For Julia dz₀ = the offset and dc = 0.
- **Rebasing (Zhuoran)**: when |z|² < |dz|², or orbit A runs out, set dz = z and go on along orbit B from its start. This keeps dz small and removes the glitches of plain perturbation. No series approximation and no glitch detection are needed.
- **Bail-out and colors** are the kernel's and `colorize`'s:
  - The bail-out is 256 with smooth coloring and 4 without.
  - Smooth value: `v = i + 1 − log₂(½·log₂|z|²)`.
  - `t = smooth ? log(v + 1)/log(maxIter + 1) : v/maxIter`, then the palette entry is `round(√min(1, t)·255)`.
  - Points that never escape are `BG_RGB`.
- **Bulb test** (Mandelbrot): the kernel's cardioid and period-2 tests, shrunk by a margin of 10⁻⁵. A sample's position is only good to about 10⁻⁷ in float32. A point in the margin is iterated, so the margin costs time, never a pixel.
- **No periodicity check.** The kernel stops when an orbit comes back to within 10⁻¹⁴ of a saved point. In float32, at a deep zoom, every sample's z rounds to the reference's for hundreds of steps. When the reference is in a cycle, a full-z check would call escaping points "inside". A check on dz would need the cycle's period, and it would still misjudge points near a component's edge. So a point that never escapes costs `maxIter` iterations on the graphics card. The bands below keep this from stalling the page.
- **Accuracy** (`escapeOrbit.test.js`; 96 × 72 samples; measured 2026-12-13):
  - The float32 loop, run in JavaScript with `Math.fround`, agrees with the kernel about as well as the kernel agrees with itself when the points move by 1/10,000 of a pixel.
  - Worst of nine views, from the whole set to 10¹³ and Julia spirals at 10⁸: "inside" flips on 0.6% of pixels, the palette index is off by more than 2 on 5.7%, and the mean index difference is 0.40.
  - The test allows 1.5%, 8% and 0.6.

### Passes in bands (`escapeGpu.js`)

- A pass draws into a spare picture (RGBA8, linear filtering). Each kind of pass (preview and sharp) has one picture on screen and one spare. `keep()` swaps them, so the picture on screen is never written to.
- The work is sent in **bands of rows**, one band per animation frame. Each band is fenced, and the next waits for the fence. A band's size is its worst case, rows × width × `maxIter` sample iterations:
  - It starts at 2²² and doubles when a band that used its budget was done by the next frame.
  - It halves when a band was not done two frames later.
  - It stays between 2¹⁶ and 2²⁸, so no draw holds the graphics card long enough to stall the page or trip a driver's watchdog.
- Previews go before sharp passes. `cancel()` drops the pass's remaining bands, and a band already sent is ignored when it finishes.
- `show()` is one draw of `present.frag.glsl`. Canvas pixel (X, Y) shows the picture at `origin + (X + ½, Y + ½)·step`, with `step = view.dx/best.dx` and `origin = ((view.x0 − best.x0)/best.dx, (best.y0 − view.y0)/best.dx)`. It samples bilinearly, like `drawImage` with smoothing. Pixels the picture does not cover are the background.
- **Context loss**: every pass is cancelled and the pictures are dropped. While lost, `isBusy()` is false and no pass starts. After the restore, both passes run again and give the same picture. If the context does not come back, the toolkit asks for a restart on the processor path.

## 2. Chaos game and Barnsley fern (`_shared/ifs/ifsGpu.js`, `chaosGame/gpu.js`, `barnsley/gpu.js`)

The processor path follows one point for up to millions of steps and counts the pixels it lands on (`plotAccumulator`). On the graphics card, up to **65,536 walkers** move at once. Each walker is a chain of its own, and their counts add up to the same kind of picture:
1. **Step** (`step.frag.glsl`, one per module): every walker, a texel of a 256 × N `rgba32f` pair holding x, y and its last map, takes one random map.
   - The chaos game picks a target, and again up to 50 times while the corner rule forbids it, then jumps the ratio of the way. This is `chaosPoints`' logic.
   - The fern picks a map by the normalized weights and applies it. This is `fernPoints`' logic.
2. **Random numbers** (`hash.glsl`): no state is kept. The number for walker w at step s, draw d, is `lowbias32(lowbias32(lowbias32(seed ^ w) ^ s) ^ d) >> 8` divided by 2²⁴. The seed is `createRng(cfg.seed)()·(2³¹−1)`. The same seed gives the same picture on every device, whatever the chunk sizes. These numbers are not the processor path's, so the GPU and processor pictures agree as pictures, not pixel for pixel.
3. **Splat** (`splat.vert.glsl`, `splat.frag.glsl`): one instanced `POINTS` draw, with instance i = walker i, adds 1 per walker to an `rgba32f` count target with additive blending. That needs `EXT_float_blend` (`caps.floatBlend`; toolkit §1). Pixel mapping:
   - Chaos game: `floor(x·size)`, `floor(y·size)`.
   - Fern: `floor((x − minX)·sx)`, `floor(h − 1 − (y − minY)·sy)`.

   Points outside fall outside the viewport and are dropped, as the processor path drops them.
4. **Colors** (`max.frag.glsl`, `tone.frag.glsl`): the largest count comes from 2 × 2 maximum passes down to 1 × 1. Then `plotAccumulator`'s formula is applied: `t = (log(1 + c)/log(1 + max))^γ`, palette entry `round(64 + 191·t)`, background where c = 0. γ is 0.6 for the chaos game and 0.45 for the fern. The result is drawn in the processor path's box.
- **Burn-in**: the walkers all start at one point, (0.5, 0.5) for the chaos game and (0, 0) for the fern, and take `burnInFor` steps before they count.
  - They must spread apart: e^(entropy·steps) must pass 65,536 × 1000.
  - In the chaos game they must also reach the fractal to within ¼ pixel at contraction 1 − ratio.
  - The total is between 32 and 400 steps.
  - The processor path's chaos game skips its first 21 points, so the GPU path counts 21 fewer.
- **Chunks**: each animation frame runs some rounds (one step and one splat of every walker) and shows the picture so far.
  - The first chunk runs inside `create()`, so a picture starts with one round.
  - The round count doubles while the graphics card keeps up and halves when it falls behind (`nextRounds`, 1 to 32). `staticGpu.js` tells the generator how many frames the last chunk took.
  - Burn-in steps are spread over the chunks, 4 to a round.
  - In the first version, the first chunk was 8 rounds plus the whole burn-in, and nothing cancelled it. Thirty opens and closes of the fern took 185 s on the software renderer, and the test timed out. Now they take 21 s, the final full draw included.

## 3. L-system (`lsystem/gpu.js`)

- The rewriting and the turtle stay on the processor. Each is one long chain of steps, each depending on the last.
- The drawing was the cost, up to two million strokes on a 2D canvas. Now the segments go to one vertex buffer and are drawn as instanced quads, `SEGMENTS_PER_DRAW` = 250,000 per call, alpha-blended.
- `segment.vert.glsl` widens each segment into a quad with round caps, the width `lineWidthFor(s, dpr)`, and the color of its run's bucket. A run is `ceil(n / 64)` segments, and its shade is `bucketShade(b)`, through the palette texture. `segment.frag.glsl` gives coverage from the distance to the segment.
- The fit (`fitSegments`), the stats, the depth-cap notice and a rules error (background only) are the processor path's.

## 4. Common (`_shared/staticGpu.js`, lifecycle)

- The chaos game, the fern and the L-system run through `staticGpuInstance`. A generator draws into an RGBA8 layer the size of the canvas, one chunk per animation frame. Each chunk is fenced, and the next starts once the fence has signaled.
- The layer is copied to the canvas after each chunk. For a sweep step it is copied only at the end. Progress is reported.
- `isBusy()` is true until the picture is finished. After a restore, the picture is drawn again.
- Every GPU path returns `path: "gpu"` and, outside production builds, `__debug.gpu`.
- If the context is lost and not back within 3 s, the toolkit calls `ctx.requestRestart({ forceProcessor: true })`.
- With `preserveDrawingBuffer`, Download image, the saved picture and the catalog picture read the finished canvas.

## Tests

- `escapeOrbit.test.js` (jsdom) covers the orbits and the reference choice. It runs the float32 perturbation loop against the kernel at nine views, and shows that plain float32 fails at 10⁸.
- `escape.gpu.test.js`:
  - GPU against processor at the default view, with plain counts, in Seahorse Valley at 10⁴, 10⁸ and 10¹², for each Julia preset, and on a Julia spiral at 10⁶. Measured differences: 0.00 to 0.43 at the default views and presets, 0.06 to 1.42 in the deep zooms. The limits are 1 and 3. The share of points that never escape is the same.
  - `isBusy`, and that after a pinch the settled picture equals a fresh instance's.
  - A drag moves the picture pixel for pixel at once.
  - A pinch matches bilinear `drawImage` within 2/255.
  - Bands: at most 2²⁸ per band, at least 6 for 640 × 480 × 5000.
  - Context restore, and a settings change.
- `similar.ifs.gpu.test.js`:
  - Every preset against the processor path: differences 0.21 to 1.35 (limit 4), lit pixels and brightness within 1% (limit 4%).
  - Every point counted once.
  - Seed determinism.
  - `create()` sends at most one round.
  - `nextRounds`.
  - No haze at jump ratios 0.1, 0.25 and 0.9.
  - Restore.
- `similar.lsystem.gpu.test.js`:
  - Each preset against the processor path: differences 0.11 to 1.10 (limit 3).
  - Bucket colors.
  - A rules error.
  - The depth cap.
  - Restore.
- `lifecycle.fractals.gpu.test.js`, for all five:
  - 30 opens and closes, then a picture.
  - `toBlob` and `makeThumbnail` are not blank.
  - The catalog picture is not blank.
  - A context lost for good asks for a processor restart after about 3 s and not before 0.8 s, and `isBusy()` is false while lost.
- `toolkit.gpu.test.js`: `caps.floatBlend`, and sampled targets.
