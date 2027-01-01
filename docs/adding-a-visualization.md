# Adding a visualization to the studio

Each visualization, in the Studio (`/studio`, with sound) or the Library (`/library`), is one folder under
`web-client/src/studio/visualizations/`. The full contract is in
[`specs/003-visualization-studio/contracts/visualization-module.md`](../specs/003-visualization-studio/contracts/visualization-module.md);
this is the short version.

## 1. Write the math in `kernel.js`

Plain functions, no DOM. This is what the tests check.

```js
// web-client/src/studio/visualizations/spiral/kernel.js
export function spiralPoints(count, turns) { /* … */ }
```

If it needs randomness, take an `rng` argument (a function returning [0, 1)); never call `Math.random`.

## 2. Describe the module in `index.js`

```js
import { spiralPoints } from "./kernel.js";
import { staticInstance, BG } from "../_shared/instance.js";
import { clear } from "../_shared/draw.js";
import { paletteKnob } from "../../core/palettes.js";

export default {
  id: "spiral",                 // must match the catalog entry; used in URLs and saved data
  name: "Spiral",
  animated: false,              // true → also implement step(), render(), reset()
  random: false,                // true → the studio shows a seed box; use cfg.seed / ctx.rng
  interactive: false,           // true → implement pointer(event)
  knobs: [
    { key: "count", label: "Points", type: "range", min: 10, max: 5000, step: 1, default: 500 },
    paletteKnob("palette", "viridis"),
  ],
  presets: [{ id: "dense", name: "Dense", values: { count: 5000 } }],
  create(canvas, config, ctx) {
    return staticInstance(canvas, config, ctx, (g, cfg) => {
      clear(g, BG);
      // draw spiralPoints(cfg.values.count, …) with ctx.color(cfg.values.palette, t)
    });
  },
};
```

Knob types: `range`, `choice`, `toggle`, `text`, `palette` (see `data-model.md`). Mark knobs that
restart heavy work with `live: false` so they apply on release.

Long drawing work should be a generator (`function*`) that `yield`s progress; `staticInstance`
runs it in small slices so the page never freezes. Very heavy pure computations can run in a Web
Worker: register the kernel with `registerKernel(name, fn)`, add it to `workers/kernels.js`, and call
`ctx.runKernel(name, args)`.

### Interaction

Interactive modules (`interactive: true`) get `pointer(event)` calls with positions in canvas
device pixels. Besides `down`/`move`/`up`/`leave`/`dblclick`/`key`, the studio sends:

- `wheel` with `deltaY` already converted to pixels, and `ctrlKey: true` for a trackpad pinch in
  Chrome/Firefox (zoom faster then).
- `pinch` with `scale` (ratio since the previous pinch event, > 1 zooms in) around `x`,`y`, for
  two-finger touch and Safari trackpad pinch. Pinch events arrive in bursts: update the view on
  each one but redraw at most once per animation frame.
- `up` with `cancelDrag: true` when a second finger goes down: drop the drag without applying it.

For pan/zoom modules, never paint partial results onto the visible canvas: on each input, draw the
last finished picture scaled and shifted to the new view, and swap in each finished pass (a quick
low-resolution one, then full resolution once the input settles) with a single draw. Otherwise the
picture tears into old and new strips while the user zooms, and in recorded videos. See
`visualizations/mandelbrot/escapeView.js` and research.md
[R14](../specs/003-visualization-studio/research.md).

Declare `defaultView` (as Mandelbrot and Julia do) to get on-screen Zoom in, Zoom out and Reset
view buttons; + and − arrive as `key` events. Animated or interactive modules also get a Record
video button; nothing is needed in the module for that.

See [`contracts/visualization-module.md`](../specs/003-visualization-studio/contracts/visualization-module.md).

### Sound and other things that follow Play and Pause

A module that plays something the visitor hears (the audio-reactive fluid) can follow the studio's
playback with two optional hooks (`specs/006-sync-audio-visual/contracts/audio-fluid-module.md` §7):

- `instance.setPlaying(playing)`: called when the visitor presses Play or Pause (or Space). It is **not**
  called when the loop pauses because the tab is hidden, so music keeps playing in the background.
- `ctx.requestPlay()`: starts the loop if it is paused. Call it when the visitor deliberately starts
  something that moves, such as an audio source, even under "Reduce motion (start paused)".

Modules that don't need them simply leave them out.

### Animated sweep

Every visualization has an "Animated sweep" preset that slowly moves one or two settings so the
picture morphs. Declare which ones with `sweep`; the studio adds the preset, an "Animated sweep"
toggle and a "Sweep speed" knob, and does the animating:

```js
sweep: {
  periodMs: 30000,                       // one full cycle at 1× sweep speed
  targets: [
    { key: "angle", mode: "wave", min: 15, max: 35 },   // eases back and forth
    { key: "spread", mode: "wave", min: 0, max: 1, phase: 0.25 },
  ],
  presetValues: { points: 150000 },      // optional extra values for the preset
},
```

- Modes: `wave` (continuous settings), `wrap` (angles that go round), `log` (zoom levels and
  log-scale counts), `steps` with a `list` (choices, rule numbers, text rules).
- `minIntervalMs` throttles changes for slow redraws. `{ view: "zoom" }` sweeps the zoom of a
  `defaultView` module, with `presetView` for where to zoom.
- For visualizations that finish a run (sorting, maze), use `kind: "run"` and implement
  `isDone()` on the instance: the next value is applied after each run ends and has been on
  screen for `holdMs` (1.5 s by default).
- The studio calls `update(config, changedKeys, { sweep: true })`. On those updates, keep the
  old picture until the new one is complete, then swap it in with one draw (`staticInstance`
  does this for you), and don't reseed the random generator.
- If a redraw can take longer than a frame, implement `isBusy()`: the sweep waits until it
  returns false, so each step is finished before the next.

Users can switch each declared target in or out of the sweep with a tick box next to the setting
(or a button on the canvas for the zoom), so there is nothing extra to declare for that.

`sweep.contract.test.js` checks every declaration and that a sweep step never shows a blank or
half-drawn picture. See [`contracts/sweep.md`](../specs/004-studio-home-sweep/contracts/sweep.md).

### Catalog picture

Each catalog card shows a sample picture of its visualization:
`web-client/public/thumbs/<id>.webp` (320 × 240, at most 30 KB). Say how to make it with
`thumbnail` in `index.js`. Every field is optional:

```js
thumbnail: { presetId: "plant", values: { depth: 5 }, steps: 400 },
```

- `presetId` and `values` set the knobs, and `view` sets the view for pan/zoom modules.
- `steps` is how far an animated module runs before the snapshot. `"done"` runs until
  `isDone()`.
- `quality` lowers the WebP quality for noisy pictures that would go over 30 KB.

To make or refresh pictures, run `npm run dev`, open
`http://localhost:5173/studio/__thumbnails`, check the pictures, and press **Save** (one) or
**Save all**. The dev server writes the files; commit them. `thumbnailFiles.test.js` fails until a
new visualization has its picture. The page and the writer exist only in `npm run dev`.

### WebGL 2 modules

The shared GPU toolkit (`visualizations/_shared/gpu/`) also runs GLSL ES 3.00 programs, transform
feedback and uniform blocks. The audio-reactive dunes (`visualizations/audioDunes/`) use all of it.
The full contract is
[`contracts/gpu-toolkit-webgl2.md`](../specs/006-sync-audio-visual/contracts/gpu-toolkit-webgl2.md).

- **Ask for WebGL 2**: `openGpu(canvas, { need: ["webgl2"], ctx })` returns null where it is
  missing, as with any other `need`. Then show a still picture and a message instead; the dunes do
  this, because they have no 2D version. `ctx.showMessage({ text, backdrop: "soft" })` keeps the
  picture visible around the text (a plain message covers the canvas).
- **Programs**: `gpu.program(name, fragment, { glsl: 300, vertex, attributes, transformFeedback:
  { varyings, mode: "interleaved" }, uniformBlocks: { Frame: 0 } })`. Both stages get the
  `#version 300 es` prefix, and the fragment shader declares its own `out vec4`. Uniform block
  bindings are set again after a context restore.
- **Draw calls of your own** (points, transform feedback): `gpu.useProgram(prog, uniforms)` builds
  the program if needed, makes it current, binds the uniforms as `draw()` does, and returns the
  `WebGLProgram` (null while the context is lost). Make buffers with
  `gpu.buffer(data, { dynamic: true })`; they come back from their last CPU copy after a restore.
- **After calling `gpu.gl` directly**, leave the state as `draw()` expects it:
  - no vertex array object bound;
  - `RASTERIZER_DISCARD` off;
  - no transform feedback bound, and nothing on the `TRANSFORM_FEEDBACK_BUFFER` indexed bindings;
  - nothing bound to `PIXEL_PACK_BUFFER` or `PIXEL_UNPACK_BUFFER`;
  - attribute arrays other than 0 disabled, with a divisor of 0.

  The dunes' GPU test checks this by drawing with the toolkit after a frame.
- **Blending a layer underneath**: `gpu.draw(prog, uniforms, target, { blend: "under" })` writes
  premultiplied colour under what the target already holds: `dst + src·(1 − dst.a)`.
- **Reading results without stalling**: `gpu.readbackAsync(target)` returns a handle whose `poll()`
  gives the pixels once the GPU has finished, or null until then. It never blocks.
- **A still picture drawn on the graphics card**: `staticGpuInstance(canvas, gpu, config, ctx,
  draw)` (`_shared/staticGpu.js`) is the GPU counterpart of `staticInstance`. Your generator draws
  into `layer`, one chunk per `yield`. Each chunk is fenced, and the next waits for the fence.
  - A `yield` evaluates to the number of frames the last chunk took (1: done by the next frame), so
    you can grow the chunks while the card keeps up.
  - The first chunk runs inside `create()`, so keep it small.
  - The L-system, the chaos game and the fern work this way; Mandelbrot and Julia keep
    `escapeView.js` with a GPU and a processor part. See
    [`contracts/fractals-webgl2.md`](../specs/006-sync-audio-visual/contracts/fractals-webgl2.md).
- **Data for shaders**: `gpu.target({ …, format: "rgba32f", sampled: true })` is a texture that
  shaders read and you upload to (`gpu.upload`). On WebGL 2 it needs no float-rendering extension.
  To add into a float target with `blend: "add"`, ask for `need: ["floatBlend"]` as well.
- **Shaders as files**: keep each shader in a `.glsl` file and import it with `?raw`
  (`import COMMON from "./shaders/common.glsl?raw"`). Put every number in one `config.js` and
  generate the GLSL `const` declarations from it (the dunes' `glslConstants()`). The shaders, the
  JavaScript and the CPU reference the tests compare against then share one source.
- **Compiling ahead**: a shader that takes long the first time (Windows' compiler writes out every call and many
  loops in full) can be built in the background: export `prepare()` from the module, and await `gpu.ready(program)` in
  it on a context of its own (`visualizations/kaleidoscope/create.js`). The viewer waits for `prepare(config)` before
  `create()`, while the old picture goes on. Call the expensive part of a shader in one place only.
- **Audio modules** have no Animated sweep: the sound moves them. `sweep.contract.test.js` lists them in `NO_SWEEP`.
  Add a new one there, unless it is a sound version of another (below): those are in it by themselves. Take the
  microphone with `ctx.audio ?? createAudioController({ ctx })`, and add the module to
  `visualizations/random/visuals.js` so Random can show it (a test fails until you do).

## 3. Add it to the catalog

The category decides where it appears: `sync-audio-visual` in the Studio, every other one in the Library.

Add one line to `web-client/src/studio/catalog.js` with the id, name, category, a glyph for the
card, a one-line summary, and `load: () => import("./visualizations/spiral/index.js")`. An interactive
one also needs `{ controls: "…" }`: one line under the picture on how to play with it. Then
generate its catalog picture (see "Catalog picture" above).

### A version that moves with sound

Seven visualizations of the Library have one, and the original stays as it is. It is a small file beside the
original, `visualizations/<folder>/sound.js`, made with `createSoundVersion` (`visualizations/soundVersion/create.js`):

- `base`: the original's module; `keep`: its settings that stay the visitor's.
- `createDrive()`: a function without a canvas that gets what is heard (`bass`, `mid`, `treble`, and `beat` and `ping`
  for sudden low and bright sounds) and answers with values, a view, events or cells for the original. Low, middle and
  bright sounds move one part each, and in silence the picture goes on calmly.
- `moves`: the three parts in words, for the settings' names.

Then it needs, besides the steps below for every visualization: a line in `catalog.js` with the category
`sync-audio-visual` and the original's id (`original`), a line in `visualizations/random/visuals.js`, and a `sound`
section on the original's page in the Wiki. The tests name what is missing. The whole contract is
[`contracts/sound-version.md`](../specs/010-studio-library-wiki/contracts/sound-version.md).

### Explain it in the Wiki

Write `web-client/src/studio/wiki/<id>.js`: the idea, what to look for, what to try, and one text for
each setting and preset (`wiki/julia.js` is a good example, and `wiki/shared.js` already has the texts
for the sweep, the quality and the seed). Names, limits and defaults come from the module by
themselves. `wiki.contract.test.js` names every setting and preset that has no text yet. Nothing
about how it works goes into the module.

### In the Windows and Android apps

The apps show the same studio, so a new visualization is in them without more work, if it keeps to this:

- **Texts that name where it runs** ("this browser", "the server", "this site") go into `core/wording.js`, with the app's
  version under the same name in `web-client/src/app/wording.js`. Import them from `core/wording.js`.
- **Nothing from outside**: no font, picture, script or data from another address. The apps have no network and refuse it.
  Put files beside the module and import them.
- **Files and copying** go through `saveFile` and `copyText` of `core/host.js`, not through a link or `navigator.clipboard`.

`npm run build:app` stops when one of the website's phrases or a foreign address is in the app's build.

## 4. Test it

Add `web-client/src/__tests__/studio/kernels/spiral.test.js` with a few known answers. The
contract tests (`modules.contract.test.js`, `sweep.contract.test.js`) and the save/replay test pick the new module up
automatically from the catalog. Then run:

```bash
cd web-client && npm test
npm run build:app             # the check for the apps
```
