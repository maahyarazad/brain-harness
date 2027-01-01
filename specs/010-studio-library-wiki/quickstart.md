# Quickstart: checking it

Tests need Node 22.19 or later. With an older one, put `npx -y -p node@24 -- node` in front of the program:

```powershell
cd web-client
npx -y -p node@24 -- node node_modules/vitest/vitest.mjs run
npx -y -p node@24 -- node node_modules/vitest/vitest.mjs run --config vitest.gpu.config.js --maxWorkers=4
npm run build
npm run build:app
cd ..
dotnet test --solution BrainHarness.slnx
npx -y -p node@24 -- node app/checks/windows.mjs
```

To look at it: `npm run dev` in `web-client/` and the server (`dotnet run --project server`), then http://localhost:5173.

## Story 1: Library

| Do | Expect |
|---|---|
| Open `/library`, search "spiral", choose a category | 24 visualizations in five categories; the filter works |
| Open `/studio/julia?c=…` with a link from the live website | The Julia set in the Library, same settings. Back leaves the site's page before it, not the old address |
| Import a file exported with 1.0.1; open old saved ones | All there, all open |
| A window of 320 px | The header fits; nothing scrolls sideways |

## Story 2: Wiki

| Do | Expect |
|---|---|
| Open `/wiki` and three pages | Idea, what to look for, try this, settings, presets |
| Compare a page's settings with the panel | Same names, order and limits, each explained |
| Open any visualization | Settings at the top of the side column, "How it works" in the title bar, one line of controls for interactive ones |

## Story 3: Seven with sound

For each of Phyllotaxis, Reaction–diffusion, Game of Life, Boids, Times-table circle, Julia set, Lorenz attractor:

| Do | Expect |
|---|---|
| Nothing, 10 s | It moves slowly |
| Play music for 30 s | Beats, middle and bright sounds each move their part, to the end; calm 2 s afterwards |
| Set each strength to 0 | That part stays calm |
| Boids: move the mouse, hold Shift, microphone off and on | The flock follows; Shift scares it |
| The originals in the Library | As before |

## Story 4: One canvas

| Do | Expect |
|---|---|
| Open `/studio` | Random plays at once at full width; it is not the empty fluid |
| Rest the mouse at the right side; move it away | 11 pictures slide in and out. Crossing quickly does not open them |
| Press Microphone, go full screen, pick three pictures | Full screen stays, no new question, settings beside the canvas afterwards |
| Tab to the pictures, Escape | They open and close |
| Record, move to the right side | The pictures stay closed |
| A phone | The pictures are a row under the canvas |
| Leave for the Library | The browser's microphone sign goes out |

## Story 5: Apps

`app/pack.ps1 windows`, install over the old version, network off: Stories 1 to 4. "My visualizations" is unchanged. There is no "Get the app".
