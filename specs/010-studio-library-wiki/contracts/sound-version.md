# Contract: A sound version of a visualization

## 1. The adapter `visualizations/soundVersion/create.js`

`createSoundVersion({ id, base, keep, fixed, moves, presets, thumbnail, warmUp, createDrive })` returns a module:

- `name` and `quality` of the original, `animated: true`, `stepsPerFrame: 1`, `interactive: true` (the keys M, S and D), `multiTouch` as the original, `actions` Microphone, Stop, Download data.
- `knobs`: those of the original named in `keep` (`{ key: { what is different here } }`), then group "Sound": `sensitivity`, `bass`, `mid`, `treble`. `moves` says what each range does, for their labels ("Low sounds: beats scare them"). A palette setting offers the bright palettes too.
- `presets`, and "Loud" after them.
- The hidden setting `demo`, as in the fluid and the dunes: generated levels from `audio/demo.js` in place of a microphone, for the catalog pictures and the measurements.
- `fixed`: values of the original that differ from its defaults and cannot be set here.
- `warmUp`: steps of the original before the first picture, for one that would begin with an empty one (Lorenz attractor).
- `create()` makes `ctx.audio ?? createAudioController({ ctx })` and the original's instance. It returns what the original returns when that is `unsupported`.

Each `step()`:

1. `controller.takeFrames(…)`, then the levels from `audio/soundDrive.js`.
2. `drive.step({ bass, mid, treble, beat, ping, time, values, view, pointer })` → `{ values, view, inject, events, rate }`, all optional. `time` is in seconds and counts steps of 1/60 s. `pointer` is `{ inside, held }`. The x and y of `events` and `inject` go from 0 to 1 in the picture. `createDrive({ rng })` gets `ctx.rng`; no drive uses `Math.random`.
3. The original's `step()` as often as `rate` says: a sum is kept, so 0.25 is every fourth step. At most 6 a step.

Each `render()`: when values or the view changed, `inst.update(config, changedKeys, { sweep: true })`, else `inst.render()`. Never both. When the original `isBusy()` (or, if it has `isFree()`, is not free), the change waits.

Rules:

- A drive never changes a value that starts the original again: `count` (Boids), `size` and `density` (Game of Life), `size` (Reaction–diffusion), `trail`, `x0`, `y0`, `z0`, `separation` (Lorenz).
- Pointer and keys go to the original. M, S and D are Microphone, Stop and Download data, as in the other four; the original gets a key first.
- `setInput`, `setValues` and `openVisualization` of the original do nothing. `setView` is kept for the Lorenz attractor and the Julia set.
- `reset()` starts the original and the drive again, and not the microphone.

## 2. `inject(points)` in Game of Life and Reaction–diffusion

`points`: `[{ x, y }]` from 0 to 1 in the picture. Both paths. Game of Life sets these cells alive, writes nothing into the settings and reads nothing back. Reaction–diffusion adds a spot of the size that the pointer paints. Without a call nothing changes, and the originals never call it.

## 3. The seven

Levels are 0 to 1 at the default strength and 0 to 3 at the highest. What they do follows `reach(level) = 1 − 0.3^level` (`soundVersion/motion.js`): 0.7 of the way at level 1, 0.97 at level 3, so no strength leaves the limits given.

| | Calm | Low sounds (`bass`) | Middle sounds (`mid`) | Bright sounds (`treble`) | Fixed limits |
|---|---|---|---|---|---|
| **Phyllotaxis** | The angle sways by ±0.04° around 137.508° in 40 s | Dots swell, up to 1.6 times | The angle moves away, up to 0.25° | The outer third of the seeds lights up | 50 to 1,500 seeds, 900 to begin with |
| **Reaction–diffusion** | Feed goes from 0.031 to 0.0545 and back in 120 s, kill follows it along the line from "Maze stripes" to "Coral", 0.0002 to 0.0022 above it: patterns live only there. 14 spots to begin with, then one every 20 s, so that it never dies out | Each beat drops 1 to 3 spots | Shift towards stripes (feed 0.029, kill 0.057), at most 60% of the way | Specks: up to 0.35 a step | Feed 0.029 to 0.055, kill 0.057 to 0.065 |
| **Game of Life** | 6 generations a second; a small group every 10 s | Each beat adds 3 to 6 groups of 5 cells | Up to 30 generations a second | A glider at each bright sound, two at a loud one | At most 200 new cells a second |
| **Boids** | The original's flock | Each beat scares the flock from some place at the edge, for up to 0.4 s (0.27 s for a full beat at the default strength). From places in the middle, one beat after the other pushes all birds into the corners | They fly closer together: alignment up to 2, cohesion up to 1.6 | Speed up to 1.8 times | Speed at most 6 |
| **Times-table circle** | The multiplier grows by 0.1 a second | Each beat pushes it on by up to 0.3, within 0.2 s | It grows up to 1.2 a second | Lines light up: opacity 0.45 to 1 | Multiplier 2 to N + 2, then from 2 again: with m + N every line goes where it goes with m |
| **Julia set** | c goes once around the heart of the Mandelbrot set in 120 s, at 1.035 times its edge. There the most detailed shapes are; on the circle of the original's sweep half of the way is pale dust | c moves inwards, to 0.965 times the edge: the shapes fill out | Up to 4 times as fast | c trembles by up to 0.006 | 200 steps of the formula |
| **Lorenz attractor** | The view turns once in 50 s. It opens after 3,000 steps, with a part of the path drawn | ρ from 28 up to 45 | The view turns up to 8 times as fast | The points run up to twice as fast | ρ 28 to 45 |

- **Boids and the pointer**: while the visitor's pointer is on the canvas, it alone attracts, or scares with Shift. Beats then raise the speed by half, as long as they would scare the flock. When the pointer leaves, beats scare again.
- **Lorenz and dragging**: while the visitor drags, the view does not turn by itself. It goes on from where they let go.
- **Julia set**: dragging and zooming work as in the original, and the view stays. The original draws one still picture with care, which takes two or three frames. Here c changes with every frame, so `mandelbrot/escapeView.js` has the option `live`: each change is drawn whole, in one draw, within its frame. The samples are as fine as the graphics card can do in time (`mandelbrot/pace.js`: 1 to 3.2 pixels wide). When nothing changes for 150 ms, the sharp picture comes.

`keep`: Phyllotaxis `count`, `spacing`, `palette`; Reaction–diffusion `size`, `palette`; Game of Life `rule`, `size`, `wrap`, `palette`; Boids `count`, `separation`, `radius`, `pointerMode`, `palette`; Times-table `N`, `palette`; Julia set `palette`, `smooth`; Lorenz `trail`, `palette`.

## 4. Tests for each of the seven (`__tests__/studio/soundVersion/<name>.test.js`)

With the original's instance replaced by one that writes down its calls:

1. Silence: the values stay inside the calm range for 60 s, and something still moves.
2. Each range alone moves its own part, and not the other two parts.
3. Strength 0 switches a range off. Strength 3 stays inside the fixed limits.
4. 2 s after a sound, the values are back in the calm range.
5. The same frames and the same seed give the same calls.
6. No value is changed that starts the original again.
7. One `update()` or one `render()` for each picture, never both.

And for all seven in the graphics tests: the picture changes with each range alone, a lost graphics context comes back, and the originals' tests pass unchanged.
