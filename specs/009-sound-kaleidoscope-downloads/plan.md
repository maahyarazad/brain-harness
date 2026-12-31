# Implementation Plan: Sounds and music, one Kaleidoscope, and the app's downloads

**Branch**: `009-sound-kaleidoscope-downloads` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

## Summary

The detector in `features.js` stops looking for a voice. It learns the room's background for each range of sound and lets everything count that stands out from it. The catalog keeps one Kaleidoscope. Then version 1.0.1 is packed with FFTW and offered under "Get the app".

## Technical Context

**Language/Version**: JavaScript (ES modules, Node 24 for tools), C# on .NET 11 for the apps

**Primary Dependencies**: React 18, Vite 8, .NET MAUI, NAudio.Wasapi 3.4.0, FFTW 3.3.10; nothing new

**Storage**: Browser storage for saved visualizations; `/var/www/brain-harness/downloads/` for the packages

**Testing**: Vitest (jsdom and headless Chromium), `dotnet test`, `app/checks/*.mjs`, and the user's microphone

**Target Platform**: Current browsers, Windows 10 1809 or later. Android gets the same page with its next package

**Project Type**: Web application with a server and apps around the same page

**Performance Goals**: 86 spectra a second and 60 pictures a second, as now

**Constraints**: One detector for website and apps; deterministic; saved visualizations and links keep working; published files never change

**Scale/Scope**: 4 visualizations, 1 detector, about 25 files that name the old fields

## Constitution Check

The constitution (`.specify/memory/constitution.md`) is still the blank template, so it sets no gates. Re-checked after design: unchanged.

## Project Structure

```text
web-client/src/studio/
├── audio/features.js            # the new detector
├── audio/levels.js              # uses the levels above the background
├── audio/audioController.js, audioSession.js, featureStore.js   # new names
├── catalog.js                   # one Kaleidoscope, the old id leads to it
├── core/wording.js              # texts of the website
└── visualizations/audioFluid, audioDunes, kaleidoscope, random
web-client/src/app/              # nativeSession.js, wording.js: the same for the apps
app/Maui/BrainHarness.App.csproj # version 1.0.1
app/Maui/Platforms/Windows/WasapiMicrophone.cs   # only if the user's recording shows a fault there
app/checks/studio.mjs, video.mjs
docs/app.md, README.md
```

**Structure Decision**: No new folders or packages. The server does not change.

## Order

Story 1, then 2, then 3: the packages need both. Stories 1 and 2 share only text files.
