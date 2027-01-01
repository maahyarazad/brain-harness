# Contract: The Studio's one canvas

## 1. `pages/StudioStage.jsx`

Shows one `Viewer` for all visualizations with sound, the strip, and owns the microphone. It stays mounted while the address changes inside `/studio`, `/studio/<studio id>` and `/studio/saved/<id>` of a sound visualization. Without an id it shows Random (`audio-random`).

- Random has no settings, so the canvas has the full width (`.viewer-wide`). With any other one the side column with Presets and Settings is there.
- The title bar names the visualization, with "How it works", Save, and the sharing tools as today. Random adds what is showing.
- Only Random starts without an action of the visitor. "Reduce motion" starts it paused.
- `keepAwake` only after the first Microphone, Play, full screen or pick (the viewer's `quiet`).
- Without network for the first one there is no page to go back to: the error offers "Try again", which loads the page again.

## 2. `Viewer` changes its visualization in place

The stage keeps one viewer and gives it an `openKey`: the visualization, the link's settings and the saved record. The Library mounts a new viewer each time, as today (React's `key`).

When `openKey` changes:

1. The new module loads, then its `prepare(config, { listening })`, while the old picture goes on.
2. The old instance is destroyed, a new `<canvas>` takes the place of the old one inside the same `.canvas-wrap`, and the new instance starts.
3. Notice, message, readouts, speed (1×), the phone's settings panel and the restart flag are as in a new viewer.
4. Playing or paused stays as it was.
5. A second change before the first has finished wins; the first one leaves nothing behind.
6. If loading fails, the old one stays and a notice says so.

`.canvas-wrap` is the same element before and after, so full screen stays. The keyboard focus goes to the new canvas if the old one had it.

## 3. `components/PictureStrip.jsx`

`{ entries, currentId, disabled, onPick, mode }`; `mode` is `"strip"` or `"row"`.

- Links to `addressOf(entry)` with picture and name, `aria-current="true"` on the current one, `<nav aria-label="Visualizations">`. A click with Ctrl, Shift or the middle button is left to the browser.
- **Strip**: when `(hover: hover) and (pointer: fine)` holds and the canvas is at least 600 px wide. 200 px at the right edge, as high as the canvas, over the picture, scrolls by itself.
  - Opens when the mouse has been in the right 200 px for 150 ms with no button down, when something in it gets the focus, or with its handle.
  - Closes 400 ms after the mouse has left it, with Escape (the focus goes to the canvas), and after a pick when the mouse is not over it.
  - Closed, it takes no pointer events, and its links are still reached with Tab.
  - The handle is a button of 24 × 64 px at the right edge, "Show the visualizations". It always shows, a little fainter while the mouse is not over the canvas, and is gone while the strip is open. The full-screen and zoom buttons move aside for the open strip.
- **Row**: in all other cases, under the canvas, above the playback controls: pictures of 112 × 84 px that scroll sideways. The current one is scrolled into view. Not in full screen.
- `disabled` while a button or finger is down on the canvas, and while recording. `ShareMenu` reports recording with `onRecordingChange`.
- With "Reduce motion" it opens without sliding.

## 4. One microphone: `audio/sharedAudio.js`

`createSharedAudio({ createController })` → `{ attach(ctx), destroy(), active }`.

- It makes the controller at the first `attach`, with a context that passes everything on to the `ctx` attached last: panels, messages, notices, `requestPlay`.
- `attach` returns what an instance sees as `ctx.audio`: `takeFrames`, `endFrame`, `reset`, `action`, `report`, `onSourceChange`, `setSoundGate`, `setPlaying`, `active`, `session`, and a `destroy` that only detaches.
- `setSoundGate` goes back to the default when another instance is attached.
- Random gives its visualizations `guestAudio(controller, { takeFrames, speaks })` from the same file: the frames it took for all, and no say over playing, the gate and the session's life.
- `destroy` ends the session: when the stage is unmounted.

## 5. Random

- `random/visuals.js`: ten `{ id, load, needsSound, notFirst, paced }`. The kaleidoscope is its version for Random, as today. `random.test.js` fails when the Studio gains a visualization that is missing here.
- `prepare(config)` loads the first one; for the catalog's picture (`demo`) the four it shows: fluid, Julia set, Kaleidoscope, Boids.
- The first one is never the fluid, unless a microphone is already listening, and never the Kaleidoscope, whose shader takes Windows one to two seconds the first time (`notFirst`).
- Five seconds after a change the next one is chosen and loaded, and prepares itself: the Kaleidoscope compiles its shader in the background (`gpu.ready`), on its own page too. After a failure it tries again every 15 s. At the end of its time Random changes to it; if it is not ready, to another loaded one; if there is none, the same one stays another minute.
- When listening ends while one with `needsSound` shows, its time ends 10 s later.
- One gets a smaller canvas (its `quality.scale.low`, or 0.6) when pictures are slow (`core/qualityGovernor.js`); the Kaleidoscope does that by itself (`paced`). Pointer positions are scaled with it.
- `ctx.audio ?? createAudioController(…)`, as the other visualizations.

## 6. What loads first

`build/bootAssets.js` lists for the start screen: the entry, `StudioPage.jsx` with the stage, Random, the logo, and the 11 pictures of the strip. Library, Wiki, their pictures, and each visualization load on demand.
