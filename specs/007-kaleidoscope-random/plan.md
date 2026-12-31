# Implementation Plan: Kaleidoscope and Random for Sync Audio Visual

**Branch**: `007-kaleidoscope-random` | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

## Summary

One WebGL 2 fragment shader draws the kaleidoscope: the screen is folded by mirrors into one cell, which is drawn from 20 numbers that move through 13 looks matched to the video. Two catalog entries share it. Random is a host module that runs the other modules on canvases of its own and copies them onto the visible one.

## Technical Context

**Language/Version**: JavaScript (ES modules), GLSL ES 3.00

**Primary Dependencies**: React 18 and the studio's GPU toolkit; nothing new

**Storage**: N/A

**Testing**: Vitest with jsdom; Vitest browser mode in headless Chromium for the shaders

**Target Platform**: Current browsers with WebGL 2

**Project Type**: Web application (`web-client/` only; the server does not change)

**Performance Goals**: 60 fps in the page on integrated graphics

**Constraints**: No footage shipped; modules never call `Math.random`; one graphics context per running visualization

## Constitution Check

The constitution (`.specify/memory/constitution.md`) is still the blank template, so it sets no gates. Re-checked after design: unchanged.

## Project Structure

```text
web-client/src/studio/
├── catalog.js                       # three entries
├── core/palettes.js                 # the "ember" palette
├── components/KnobPanel.jsx         # hidden when there is nothing to set
└── visualizations/
    ├── audioFluid/, audioDunes/     # accept a shared microphone (ctx.audio)
    ├── kaleidoscope/
    │   ├── index.js, custom.js      # the two modules
    │   ├── create.js, instance.js, renderer.js
    │   ├── looks.js, mapping.js     # the cycle; the voice
    │   ├── turns.js                 # which presets take turns, and when
    │   └── shaders/kaleidoscope.frag.glsl
    └── random/
        ├── index.js, instance.js    # the module; the host
        └── visuals.js               # what it chooses from
```

Tests: `src/__tests__/studio/kaleidoscope/`, `src/__tests__/studio/random/`, `src/__tests__/gpu/kaleidoscope.gpu.test.js`.
