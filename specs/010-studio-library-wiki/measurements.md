# Measurements: One-canvas Studio, a Library and a Wiki

Windows 11, Intel processor with 12 threads, NVIDIA GeForce GTX 1650 Ti. Web tests with Node 24.

## Before any change (T001, 2027-01-01, commit 33537c2, the code of version 1.0.1)

| What | Result |
|---|---|
| Web tests | 1,649 passed (119 files, 78 s) |
| Graphics tests | 754 passed (33 files, 584 s) |
| C# tests | 488 passed, 3 skipped (no ffmpeg here) |
| Website and app builds | succeed |
| First page `/studio`, cards shown (Chrome, 20 Mbit/s, 40 ms, median of 5) | 873 ms, 238 KB of scripts |

## Story 1, the Library (T017, 2027-01-01)

| What | Result |
|---|---|
| Web tests | 1,833 passed (122 files) |
| Website, apps' pages and Windows build | succeed, no warnings |
| `app/checks/windows.mjs` | everything passed: 4 with sound and 24 in the Library opened without an error; an address of 1.0.1 leads to the Library |
| Header at 320, 720 and 1,200 px | nothing scrolls sideways |

## Story 2, the Wiki (T033, 2027-01-01)

| What | Result |
|---|---|
| Web tests | 1,910 passed (126 files) |
| Website, apps' pages and Windows build | succeed, no warnings |
| `app/checks/windows.mjs` | everything passed |
| First page `/studio`, cards shown | 701 ms, 235 KB of scripts |
| One page of the Wiki | its own file of texts, and a script of 10 KB that all pages share |
| Pages at 1,400, 900, 390 and 320 px | nothing scrolls sideways |

## Story 3, seven with sound (2027-01-01)

Pictures a second (T053), each for 20 s with the demonstration sound at Medium quality, in Chrome with a screen of 60 pictures a second. Chrome used the slower of the two graphics cards here, the Intel UHD Graphics built into the processor. "Work" is the time for one picture until the card has finished it; there are 16.7 ms for it.

| Visualization | 1,200 × 900 | Work (mean, 95%) | 1,920 × 1,080 | Work (mean, 95%) |
|---|---|---|---|---|
| Boids | 60.0 | 5.8, 7.1 ms | 60.0 | 6.4, 7.8 ms |
| Reaction–diffusion | 60.0 | 5.8, 7.9 ms | 60.0 | 7.5, 9.0 ms |
| Game of Life | 59.9 | 4.5, 6.3 ms | 60.0 | 5.3, 7.2 ms |
| Lorenz attractor | 60.0 | 4.9, 6.4 ms | 60.0 | 5.4, 6.8 ms |
| Times-table circle | 60.0 | 5.1, 6.6 ms | 60.0 | 5.5, 7.0 ms |
| Phyllotaxis (processor) | 60.0 | 2.0, 3.0 ms | 60.0 | 2.2, 3.0 ms |
| Julia set, as the original draws | **24.4** | | **16.1** | |
| Julia set, each picture in one draw (8 s) | 59.0 | samples of 1.25 pixels | 59.3 | samples of 1.6 pixels |

How much the picture changes with each range alone, against silence (`soundVersions.gpu.test.js`, mean difference of a color from 0 to 255 over the last second of 3 s):

| | Silence moves it by | Low | Middle | Bright |
|---|---|---|---|---|
| Boids | 25.9 | 23.4 | 23.1 | 24.6 |
| Julia set | 4.6 | 16.6 | 7.9 | 1.2 |
| Reaction–diffusion | 90.1 | 34.5 | 62.4 | 77.4 |
| Game of Life | 57.2 | 14.4 | 41.4 | 3.9 |
| Lorenz attractor | 4.6 | 1.7 | 7.6 | 0.6 |
| Times-table circle | 12.8 | 14.2 | 14.4 | 7.2 |
| Phyllotaxis | 22.1 | 7.5 | 22.5 | 2.5 |

| What | Result |
|---|---|
| Web tests | 2,133 passed (137 files, 58 s) |
| Graphics tests | 785 in 35 files; 6 failed in the complete run and passed after their correction (a debugging hook on the processor versions, and a test that waited for the Julia set's sharp picture) |
| Website, apps' pages and Windows build | succeed, no warnings |
| `app/checks/windows.mjs` | everything passed: 11 with sound and 24 in the Library opened without an error |
| First page `/studio`, cards shown | 804 ms, 238 KB of scripts |

## Story 4, one canvas (T071 to T073, 2027-01-01)

Pictures a second inside Random (SC-004): Chrome, Intel UHD graphics, 1,200 × 900, a made-up loud sound, each 4.5 s. The fade is the one into the next row, with both running.

| Visualization | Alone | In the fade | Longest gap in the fade |
|---|---|---|---|
| Audio-reactive fluid | 59.8 | 47.5 | 333 ms (the dunes start) |
| Audio-reactive dunes | 60.0 | 43.3 | 50 ms |
| Kaleidoscope | 59.4 | 52.7 | 83 ms |
| Boids | 59.7 | 55.4 | 100 ms |
| Julia set | 60.0 | 59.3 | 33 ms |
| Reaction–diffusion | 60.0 | 55.4 | 100 ms |
| Game of Life | 60.0 | 56.1 | 117 ms |
| Lorenz attractor | 60.0 | 58.0 | 67 ms |
| Times-table circle | 60.0 | 60.0 | 17 ms |
| Phyllotaxis | 60.0 | 59.4 | 33 ms |

The Kaleidoscope's shader, in a browser that has never seen it: **13 s** in which the page stood still, also in version 1.0.1. Its picture function was called five times, and Windows' shader compiler writes out every call. Called in one place it takes 1.3 to 2.2 s, and it is now compiled in the background while the picture before goes on: the longest gap then was 17 ms, and 50 ms at the change. The picture is the same (the default look differs by at most 1 of 255).

First page (SC-005), as in T001, until the first picture of Random:

| | Before | Now |
|---|---|---|
| `/studio`, three runs of five | 804 ms (cards, Story 3) | 1,227, 1,433 and 1,438 ms; the slowest load 1,544 ms |
| Scripts before it | 238 KB | 314 to 323 KB |

Tried in Chrome, with the test sounds as microphone (T071):

- Microphone, full screen, then Boids, Kaleidoscope and Julia set from the strip: still full screen, one question, one connection, and levels from the sound after each pick (SC-006). Leaving for the Library ends the microphone.
- The strip: crossing quickly and dragging leave it closed, resting opens it, it closes 411 ms after the mouse left, and the canvas keeps its size. Tab, Escape, the handle and Enter work.
- While recording it stays closed and has no handle, and the video is saved. A phone has the row, also when turned.
- Found and corrected: the strip stayed open when the mouse, resting there, left in one jump. And a first recording that is stopped within about 1.5 s was saved as an empty file, also in version 1.0.1; now a message says that it was too short.

| What | Result |
|---|---|
| Web tests | 2,223 passed (142 files, 55 s) |
| Graphics tests | 788 of 789 in 36 files; one ran out of its 60 s (see "Everything once more") |
| Website and apps' pages | build without an error |

## Story 5, the apps (T078 and T079, 2027-01-01)

| What | Result |
|---|---|
| `app/checks/windows.mjs` | everything passed: 35 visualizations open, three changes in the Studio under one microphone session, a Wiki page in the app's words |
| `app/checks/video.mjs windows` | everything passed |
| `app/checks/android.mjs` (emulator, Android 16, network off) | everything passed |
| `app/checks/windowsPackage.mjs`, `app/checks/installer.mjs` | everything passed; the installer was only unpacked, not installed |

| Package | Bytes | SHA-256 |
|---|---|---|
| `VisualizationPlayground-1.1.0-windows-x64.msi` | 96,435,438 | `5a2c841652855d7b525fdbe21add5ec6df1185beb7c95ab63950e93003e92c94` |
| `VisualizationPlayground-1.1.0-windows-x64.zip` | 121,796,103 | `6ae6266e9833c51defcad78c90ed4591ac6b10e77219f8e94779e2d9544249d0` |

These two are for trying it out (T080). The ones for the website are made again from the merge commit (`docs/app.md` § Releasing), and then have other checksums.

## Everything once more (T084, 2027-01-01)

| What | Before (T001) | Now |
|---|---|---|
| Web tests | 1,649 (119 files, 78 s) | 2,223 passed (142 files, 55 s) |
| Graphics tests | 754 (33 files, 584 s) | 789 passed (36 files, 572 s) |
| C# tests | 488 passed, 3 skipped | 492 passed, 3 skipped (no ffmpeg here) |
| Website and app builds | succeed | succeed, no warnings |
| `app/checks/windows.mjs` | everything passed | everything passed (22 steps) |
| `/studio`, slow line, median of 5 | 873 ms until the cards, 238 KB of scripts | 1,438 ms until the first picture, 319 KB of scripts |

Graphics tests that ran out of time: with four pages at a time, one failed in the first whole run and two in the second ("every fractal asks for a restart", and Mandelbrot at 10¹²). It was not the code: alone they take 13.8 s and 12.7 s, and the code from before this feature takes 14.0 s and 12.3 s, also with every processor thread busy. All pages share one software renderer, and the new tests keep it busier: beside them, a picture of 6.5 s took 55 s. The suite now opens two pages at a time.
