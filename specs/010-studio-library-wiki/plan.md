# Implementation Plan: One-canvas Studio, a Library and a Wiki

**Branch**: `010-studio-library-wiki` | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md)

## Summary

The catalog moves to `/library`, the explanations to `/wiki`. Seven visualizations get sound versions through one adapter around the existing modules. `/studio` becomes one canvas that plays Random, with the pictures of all sound visualizations at its right side. The server does not change.

## Technical Context

**Language/Version**: JavaScript (ES modules, Node 24 for tools), React 18; C# on .NET 11 only for the apps' version number

**Primary Dependencies**: React 18, Vite 8; nothing new

**Storage**: Browser storage for saved visualizations, format unchanged

**Testing**: Vitest (jsdom, and headless Chromium for graphics), `dotnet test`, `app/checks/*.mjs`, the user's microphone

**Target Platform**: Current browsers, Windows 10 1809 or later, Android 7.0 or later

**Project Type**: Web application with a server, and apps around the same page

**Performance Goals**: 50 pictures a second with sound; at most 350 KB of scripts before the first picture

**Constraints**: Old addresses, saved records and export files keep working; the originals draw exactly as before; the apps work without network; one draw for each picture, also in the adapter

**Scale/Scope**: 35 visualizations (11 Studio, 24 Library), 28 Wiki pages that explain 123 settings and 122 presets, 5 kinds of page

## Constitution Check

The constitution (`.specify/memory/constitution.md`) is still the blank template, so it sets no gates. Re-checked after design: unchanged.

## Project Structure

### Documentation

```text
specs/010-studio-library-wiki/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/addresses.md        # sections, addresses, old links, previews
├── contracts/wiki-page.md        # the form of a page and its tests
├── contracts/sound-version.md    # the adapter and the seven mappings
├── contracts/studio-stage.md     # one canvas, the strip, one microphone, Random
└── measurements.md               # written while building
```

### Source Code

```text
web-client/src/
├── Root.jsx                              # /library and /wiki are addresses of their own
├── site.js                               # the site's description
└── studio/
    ├── catalog.js                        # 35 entries; the section follows from the category
    ├── StudioPage.jsx                    # the frame: header, route, Studio; loads the two pages below on demand
    ├── pages/LibraryPage.jsx, WikiPage.jsx, StudioStage.jsx                 # new
    ├── components/Viewer.jsx             # changes its visualization in place; no explanation
    ├── components/PictureStrip.jsx       # new
    ├── components/HowItWorks.jsx         # removed
    ├── core/addresses.js                 # new: every address is made and read here
    ├── audio/soundDrive.js               # new: levels with Sensitivity and strengths, taken out of the kaleidoscope
    ├── audio/sharedAudio.js              # new: one microphone for the Studio, taken out of Random
    ├── wiki/index.js, shared.js, <id>.js # new: 28 pages
    └── visualizations/
        ├── soundVersion/create.js        # new: the adapter
        ├── phyllotaxis|grayScott|life|boids|timesTable|julia|lorenz/sound.js   # new: the seven
        ├── grayScott|life/{index,gpu}.js # one added function, inject()
        └── random/{index,instance,visuals}.js
web-client/build/openGraph.js, bootAssets.js
web-client/public/thumbs/                 # seven new pictures
app/Maui/BrainHarness.App.csproj          # 1.1.0
app/checks/*.mjs                          # the new addresses
README.md, docs/adding-a-visualization.md, docs/app.md
```

**Structure Decision**: The folder names stay. `StudioPage.jsx` keeps its name, because the start screen's list (`build/bootAssets.js`) finds the first page by it.

## Order

Story 1, then 2, 3, 4, 5. Story 3 needs only Story 1 (the section) and its texts go into the Wiki of Story 2. Story 4 needs all three. After Story 1 and until Story 4, `/studio` shows the sound visualizations as cards, so each story can be tried and nothing is half done.

## Risks

| Risk | What is done |
|---|---|
| The Julia set is the most expensive picture (18 to 46 ms, `specs/005`) | It takes a new point only when the last picture is finished, and draws smaller when pictures are slow. Measured before the strip is built (T053) |
| Changing the visualization inside the viewer touches its most delicate code | The behaviour is fixed in `contracts/studio-stage.md` § 2 and tested first. The Library goes on mounting a new viewer each time |
| Random starts as the first thing visitors see | It loads one visualization, and the next in the background. The loading time is measured before and after |
| Seven new graphics paths at once | The adapter adds none: it uses the originals' paths, which have tests already |
