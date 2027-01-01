# Contract: A sound version of a visualization

## 1. The adapter `visualizations/soundVersion/create.js`

`createSoundVersion({ id, base, keep, fixed, presets, thumbnail, createDrive, quality })` returns a module:

- `name` of the original, `animated: true`, `stepsPerFrame: 1`, `interactive` and `multiTouch` as the original, `actions` Microphone, Stop, Download data.
- `knobs`: those of the original named in `keep`, then group "Sound": `sensitivity`, `bass`, `mid`, `treble`.
- The hidden setting `demo`, as in the fluid and the dunes: generated levels from `audio/demo.js` in place of a microphone, for the catalog pictures and the measurements.
- `fixed`: values of the original that differ from its defaults and cannot be set here.
- `create()` makes `ctx.audio ?? createAudioController({ ctx })` and the original's instance. It returns what the original returns when that is `unsupported`.

Each `step()`:

1. `controller.takeFrames(…)`, then the levels from `audio/soundDrive.js`.
2. `drive.step({ bass, mid, treble, power, onset, sounding, time, values, rng, pointer })` → `{ values, view, inject, events, rate }`, all optional. `time` counts steps of 1/60 s. `rng` is `ctx.rng`, never `Math.random`.
3. The original's `step()` as often as `rate` says: a sum is kept, so 0.25 is every fourth step. At most 6 a step.

Each `render()`: when values or the view changed, `inst.update(config, changedKeys, { sweep: true })`, else `inst.render()`. Never both. When the original `isBusy()`, the change waits.

Rules:

- A drive never changes a value that starts the original again: `count` (Boids), `size` and `density` (Game of Life), `size` (Reaction–diffusion), `trail`, `x0`, `y0`, `z0`, `separation` (Lorenz).
- Pointer and keys go to the original. M, S and D are Microphone, Stop and Download data, as in the other four; the original gets a key first.
- `setInput`, `setValues` and `openVisualization` of the original do nothing. `setView` is kept for the Lorenz attractor and the Julia set.
- `reset()` starts the original and the drive again, and not the microphone.

## 2. `inject(points)` in Game of Life and Reaction–diffusion

`points`: `[{ x, y }]` from 0 to 1 in the picture. Both paths. Game of Life sets these cells alive, writes nothing into the settings and reads nothing back. Reaction–diffusion adds a spot of the size that the pointer paints. Without a call nothing changes, and the originals never call it.

## 3. The seven

Levels are 0 to 1 at the default strength; higher strengths reach further, up to the limits given.

| | Calm | Low sounds (`bass`) | Middle sounds (`mid`) | Bright sounds (`treble`) | Fixed limits |
|---|---|---|---|---|---|
| **Phyllotaxis** | The angle sways by ±0.04° around 137.508° in 40 s | Dots swell, up to 1.6 times | The angle moves away, up to 0.25° | The outer third of the seeds lights up | 1,500 seeds at most |
| **Reaction–diffusion** | Feed and kill follow the original's sweep in 120 s; one spot every 20 s, so that it never dies out | Each beat drops 1 to 3 spots | Shift towards stripes (feed 0.029, kill 0.057), at most 60% of the way | Specks, at most 2 a step | Feed 0.025 to 0.06, kill 0.056 to 0.065 |
| **Game of Life** | 6 generations a second; a small group every 10 s | Each beat adds 3 to 6 groups of 5 cells | Up to 30 generations a second | A glider at each bright beat, at most 4 a second | At most 200 new cells a second |
| **Boids** | The original's flock | Each beat scares the flock from a random place for 0.3 s | They fly closer together: alignment up to 2, cohesion up to 1.6 | Speed up to 1.8 times | Speed at most 6 |
| **Times-table circle** | The multiplier grows by 0.1 a second | Each beat pushes it on by up to 0.3, within 0.2 s | It grows up to 1.2 a second | Lines light up: opacity 0.35 to 0.95 | Multiplier 2 to 100, then from 2 again |
| **Julia set** | c goes round the circle of radius 0.7885 in 120 s | The radius moves by up to 0.04 | Up to 4 times as fast | c trembles by up to 0.006 | 200 steps of the formula |
| **Lorenz attractor** | The view turns once in 50 s | ρ from 28 up to 45 | The view turns up to 8 times as fast | The points run up to twice as fast | ρ 28 to 45 |

- **Boids and the pointer**: while the visitor's pointer is on the canvas, it alone attracts, or scares with Shift. Beats then raise the speed by half for 0.3 s instead. When the pointer leaves, beats scare again.
- **Lorenz and dragging**: while the visitor drags, the view does not turn by itself. It goes on from where they let go.
- **Julia set**: dragging and zooming work as in the original, and the view stays.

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
