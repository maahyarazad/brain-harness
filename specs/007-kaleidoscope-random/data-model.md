# Data Model

Nothing is stored. These are the in-memory shapes.

## Look (`kaleidoscope/looks.js`)

`[at, numbers]`: `at` is where in the cycle the look is reached (0 to 1, ascending); `numbers` has one value per `LOOK_FIELDS` name. `lookAt(phase)` blends the two neighbours, and the last blends into the first.

## Kaleidoscope settings (`kaleidoscope/instance.js` `DEFAULTS`)

| Setting | Default | Range |
|---|---|---|
| segments | "4" | 4, 6, 8, 10, 12, 16 |
| zoom | 1 | 0.4 to 3 |
| rotation | 0 | 0 to 360° |
| spin | 0 | −45 to 45° per second |
| speed | 1 | 0 to 3 |
| detail | 1 | 0.4 to 2 |
| warp | 1 | 0 to 4 |
| sparks | 1 | 0 to 4 |
| palette | ember | ember, the vivid and the usual palettes |
| saturation | 1 | 0 to 2 |
| contrast | 1 | 0.5 to 1.6 |
| bass, mid, treble | 1 | 0 to 3 |

## Random's state (`random/instance.js`)

- `current`: the visualization showing: `{ module, canvas, handle, inst, live, broken }`.
- `leaving`: the one fading out, or null.
- `played`, `stay`: playing time so far and the length chosen, in milliseconds.
- `usable`: the visualizations that have not failed to start.

Transitions: showing → (`played ≥ stay`) → fading for 1.5 s, or a cut on a slow device → showing. A broken `current` is replaced by the same module, keeping `played` and `stay`.
