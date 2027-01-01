# Research: One-canvas Studio, a Library and a Wiki

Read in the code on 2027-01-01, at commit 687a770.

## R1: Where each section lives

**Decision**: `/studio`, `/library`, `/wiki`. The section of a visualization follows from its category: `sync-audio-visual` is the Studio, all others are the Library. Old addresses are led on in the page, with `history.replaceState`.

**Rationale**: `Root.jsx` sends every unknown address to `/studio`, so the two new ones must be added there. The server (`SiteEndpoints.PageFiles`) and the app (`PageAddresses.For`) already accept any page address, and nginx passes everything on, so none of them changes. Saved records and exported files hold only the visualization's id, not an address.

**Alternatives considered**: Leaving `/studio/<id>` for all 35: no old link would need leading on, but the address would contradict the section. Redirects in the server: a deploy of the server, and the apps would still need their own.

## R2: What stays at `/studio`

**Decision**: `/studio?view=mine`, `/studio?view=apps` and `/studio/saved/<id>` keep their addresses.

**Rationale**: They belong to both sections, `docs/app.md` and the checks name them, and moving them gains nothing for visitors.

## R3: Explanations as data

**Decision**: One file for each page, `studio/wiki/<id>.js`, with a plain object ([wiki-page.md](./contracts/wiki-page.md)), loaded when the page opens. `howItWorks` leaves the modules. Settings and presets are listed from the module itself; the page adds the explanation by key.

**Rationale**: 123 settings and 122 presets need a text. Taking names, limits and defaults from the module keeps them right, and a test can find missing and left-over texts. No Markdown library is needed.

**Alternatives considered**: Markdown files: a new dependency, and texts could not be checked against the settings. Leaving the texts in the modules: every visitor would load them with the picture.

**Found**: Interactive ones explain their controls only in "How it works". Without it nobody would find Shift in Boids. So each interactive entry gets one line, `controls`, shown under the canvas (FR-009).

## R4: Sound versions as an adapter

**Decision**: `createSoundVersion({ base, … })` makes a module that creates the original's instance and changes its settings with the sound ([sound-version.md](./contracts/sound-version.md)).

**Rationale**: All seven take new values in `update()`, and five have tested graphics paths. Three facts shape the adapter:

- **`update()` draws.** In all of them it ends with `render()`. Calling it in `step()` and drawing again in `render()` would double the cost. So the adapter collects the changes in `step()` and calls `update()` *instead of* `render()` once a picture.
- **Random ignores `stepsPerFrame`.** It calls `step()` once for each of its own, but the Lorenz attractor needs 3 and Game of Life 0.25. So the adapter itself counts the original's steps, and declares `stepsPerFrame: 1`. That also lets sound change the speed.
- **Some values start the original again**: in Game of Life `size`, `density` and a new `input`, in Lorenz `trail` and the starting point, in Boids `count`, in Reaction–diffusion `size`. Sound must never change these.

**Alternatives considered**: A Microphone button in the originals: their saved copies, links and pixel tests would be affected, and the user wants them in two sections. Seven new visualizations: about 2,000 lines again.

## R5: Adding cells and chemical

**Decision**: Game of Life and Reaction–diffusion get one added function, `inject(points)`, on both paths. Nothing else changes in them.

**Rationale**: Imitating a pointer does not work for Game of Life: "down" reads a cell back from the graphics card, which waits for it, and "up" stores all cells in the settings, at most 4,000, which starts it again. In Reaction–diffusion it would mix with the visitor's own drawing.

## R6: Boids

**Decision**: There is room for one attractor. While the visitor's pointer is on the canvas, it is the visitor's, and beats show as bursts of speed. Without a pointer, a beat scares the flock for about 0.3 s, from some place at the edge: in the first try the places were anywhere, and a steady beat kept all birds in the corners.

**Rationale**: The shader takes one point (`uAttractor`). The user asked to keep playing with the flock, so the visitor comes first. The adapter sends the same events the viewer sends, so Shift works as before.

## R7: Phyllotaxis and Julia set

**Decision**: Phyllotaxis draws its own sound version from the original's `phyllotaxisPoints`, on a 2D canvas, with at most 1,500 seeds. The Julia set takes a new point only when `isBusy()` is false, with `{ sweep: true }`.

**Rationale**: No setting of Phyllotaxis can light the outer seeds. The Julia set shows a coarse preview after an ordinary `update()`, which would flicker; its animated sweep already solves that and swaps in finished pictures.

## R8: One canvas that stays

**Decision**: In the Studio the viewer stays mounted and changes its visualization in place. Only the `<canvas>` inside is replaced, as `canvasEpoch` does today after a restart.

**Rationale**: Full screen belongs to `.canvas-wrap`. Today another visualization means another `key`, so a new viewer, and the browser would leave full screen. A canvas keeps the kind of context it was first given, so the canvas itself must be new.

**Alternatives considered**: One 2D canvas that copies, as Random does: one more copy for each picture, and settings and share links would have to reach through it.

## R9: One microphone

**Decision**: `audio/sharedAudio.js` owns the audio controller for the whole Studio. Instances get it as `ctx.audio`.

**Rationale**: The fluid, the dunes and the Kaleidoscope already use `ctx.audio ?? createAudioController(…)`, and Random gives its visualizations such a limited controller (`audioFor`). That part moves into the shared file. As a gain, choosing a preset no longer ends the microphone (today "Choose it before you press Microphone").

## R10: Random with ten

**Decision**: The list names `{ id, load, needsSound }`. An optional `prepare(config)` of a module loads what `create()` needs; the viewer waits for it. After showing one, Random loads the next in the background. If that fails, it chooses among those it has.

**Rationale**: `create()` must return at once, so the first one is loaded before. Today all are imported together; with ten this would put about 200 KB more in front of the first picture.

**Found**: Random never applies a quality level. Its kaleidoscope has a version of its own that draws smaller on slow devices. For the others, Random makes the child's canvas smaller by the module's `quality.scale` when pictures are slow; the copy is scaled up.

## R11: The strip

**Decision**: An element beside the canvas inside `.canvas-wrap`, 200 px wide, with links. It opens after the mouse has rested there for 150 ms, closes 400 ms after it left. Whether there is a mouse is asked with `(hover: hover) and (pointer: fine)`.

**Rationale**: The pointer also plays with the picture (fluid, Boids), so it must not open on the way past. Recordings and images read only the `<canvas>`, so the strip cannot be in them; it stays closed while recording only so that nobody changes the picture by mistake. 11 pictures of 4:3 need about 1,650 px, so the strip scrolls; being an element of its own, its wheel does not zoom the picture.

## R12: The screen of a phone

**Decision**: `keepAwake(true)` in the Studio only after the first action of the visitor: Microphone, Play, full screen or a pick.

**Rationale**: `Viewer.jsx` keeps the screen on while something plays. The Studio now plays by itself, so an app left on its first page would never let the phone sleep.
