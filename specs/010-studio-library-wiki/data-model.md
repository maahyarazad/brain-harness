# Data Model: One-canvas Studio, a Library and a Wiki

Nothing new is stored. Saved records and exported files keep their format (`formatVersion: 1`).

## 1. Catalog entry (`studio/catalog.js`)

| Field | Meaning |
|---|---|
| `id` | Never changes once published. The seven: `audio-phyllotaxis`, `audio-gray-scott`, `audio-game-of-life`, `audio-boids`, `audio-times-table`, `audio-julia`, `audio-lorenz` |
| `name` | The sound versions have the same names as their originals |
| `category` | `sync-audio-visual` or one of the five Library categories |
| `glyph`, `summary`, `load` | As today |
| `controls` | New, for interactive ones: one line on how to play with it |
| `original` | New, only for the seven: the id of the original, which also names the Wiki page |

Derived, never written down: `STUDIO` (11, in the strip's order) and `LIBRARY` (24).

Order in the Studio: Random, fluid, dunes, Kaleidoscope, Boids, Julia set, Reaction–diffusion, Game of Life, Lorenz attractor, Times-table circle, Phyllotaxis.

Rules:

- `findEntry(id)` finds all 35, and leads `kaleidoscope` to `kaleidoscope-custom` as today.
- Each entry has a picture `public/thumbs/<id>.webp`, 320 × 240, at most 30 KB. All 35 together at most 500 KB, the limit of today (28 take 279 KB).

## 2. Wiki page (`studio/wiki/<id>.js`)

28 pages: the 24 Library ids and `audio-fluid`, `audio-dunes`, `kaleidoscope-custom`, `audio-random`. Fields: [contracts/wiki-page.md](./contracts/wiki-page.md).

## 3. Sound version

| Part | Rule |
|---|---|
| Settings "Sound" | `sensitivity` 1 to 3, default 1; `bass`, `mid`, `treble` 0 to 3, default 1. Same keys and limits as the Kaleidoscope |
| Settings of the original | Only those that sound does not move, with the original's keys and labels. Defaults may differ, palettes offer the bright ones too, and Phyllotaxis has narrower limits (50 to 1,500 seeds) |
| Presets | At least two of the original's looks, and "Loud" (`bass`, `mid`, `treble` at 3) |
| Saved record | Like any other: `vizId` is the `audio-…` id |

## 4. Levels for one step (`audio/soundDrive.js`)

`{ bass, mid, treble }`, each 0 to 3: the smoothed levels after Sensitivity and strength, exactly as the Kaleidoscope has them today; `beat` and `ping`, each 0 to 3: how strong a low or a bright sound is that starts in this very step, else 0. All are 0 in silence.

## 5. Random

| State | Meaning |
|---|---|
| `items` | `{ id, load, needsSound, notFirst, paced }`, ten of them; only the fluid has `needsSound`, and only the Kaleidoscope `notFirst` and `paced` |
| loaded | Modules that were loaded and have prepared themselves (`random/loader.js`) |
| `current`, `leaving` | As today |
| `next` | The one loading in the background, or ready |

Changes: after 3 to 5 minutes of playing time; or 10 s after listening ended while one with `needsSound` shows. Never the same one twice in a row.

## 6. The Studio's microphone (`audio/sharedAudio.js`)

| State | Entered by | Left by |
|---|---|---|
| none | Opening the Studio | Microphone |
| listening | Microphone | Stop, an error, leaving the Studio |
| paused | Pause, a hidden page | Play, the page is back |

Changing the visualization, a preset or Reset does not change the state.
