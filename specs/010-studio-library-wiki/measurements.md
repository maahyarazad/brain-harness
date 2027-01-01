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
