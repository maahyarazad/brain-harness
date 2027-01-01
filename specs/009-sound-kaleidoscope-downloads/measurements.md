# Measurements

On the user's Windows 11 computer, 2026-12-31. The numbers belong to the goals in [spec.md](./spec.md).

## Before any change (T001)

| Check | Result |
|---|---|
| `npm test` | 1,606 passed, 117 files |
| `npm run build`, `npm run build:app` | built |
| `dotnet test` | 488 passed, 3 skipped (ffmpeg is not installed) |

## Story 1: sounds and music

### The whole path, without a person (T016)

Chromium with a WAV file instead of the microphone, the C# server with FFTW, the built website. The file: 3 s of a quiet room (−55 dBFS), a generated song of 20 s (−25 dBFS, drums, bass and chords without a gap), 3 s of room, a held note of 8 s, room. The numbers are the panel's bass, mid and treble on average.

| Visualization | Song, first 4 s | Song, last 4.5 s | Note, from its 5th second | Room |
|---|---|---|---|---|
| Fluid, **before** | 0.56 0.57 0.28 | **0 0 0** | **0.01 0.01 0** | 0 |
| Dunes, **before** | 0.46 0.50 0.24 | **0 0 0** | **0 0 0** | 0 |
| Kaleidoscope, **before** | 0.50 0.52 0.49 | **0 0 0** | **0 0 0** | 0 |
| Fluid | 0.91 0.94 0.45 | 0.91 0.93 0.49 | 1.00 1.00 0.40 | 0 |
| Dunes | 0.88 0.93 0.42 | 0.83 0.88 0.45 | 1.00 1.00 0.40 | 0 |
| Kaleidoscope | 0.90 0.92 0.87 | 0.85 0.87 0.87 | 1.00 1.00 0.87 | 0 |
| Random | 0.90 0.93 0.48 | 0.85 0.87 0.49 | 1.00 1.00 0.41 | 0 |

Nothing was lost on the way: 2,966 blocks sent, 2,966 spectra received. So the user's fault was the detector alone, as far as a file instead of a microphone can show it.

### The detector alone

| Goal | Result |
|---|---|
| SC-001: song, held note, singing | reached, `soundDetection.test.js`, at both sizes |
| SC-002: steady noise alone | reached in the tests (40 s each). In a longer trial with 20 other random noises of each kind, 160 minutes in all, 30 of 826,560 frames counted: two blips of a sixth of a second |
| SC-003: a noise that is switched on | 60 trials: ignored after 11.2 s (median), 14.1 s at most |
| Time for one spectrum | 0.027 ms, before 0.012 ms. One arrives every 11.6 ms |

Real sounds, 30 s each at −25 dBFS, share of the frames that count, before → now:

| | Quiet room | Rumble of −28 dBFS |
|---|---|---|
| Sound of `kaleidoscope_sample.mp4` | 53% → 100% | 27% → 100% |
| Windows' Alarm01, 05, 08 | 54, 55, 51% → 88, 80, 51% | 42, 49, 41% → 100, 75, 57% |
| Windows' Ring01, 05, 08 | 60, 64, 64% → 60, 82, 92% | 48, 61, 60% → 68, 100, 87% |

The rest of the time those pieces are silent. On the user's recording of 3 December (levels only, rebuilt from 32 ranges) the picture now rests for 17 s and then answers single events; before, it switched on and off 18 times in 40 s.

### Suites (T015)

| Check | Result |
|---|---|
| `npm test` | 1,654 passed, 118 files |
| `npm run test:gpu` | 755 passed, 33 files, 9.6 minutes |
| `app/checks/windows.mjs`, Debug build | all passed in 2 of 3 runs. In the first, "a page whose program crashed is opened again" timed out after 30 s; the other two took 2.4 s and 2.2 s. It is not part of this change, and was not seen before |

## Story 2: one Kaleidoscope (T025)

| Check | Result |
|---|---|
| `npm test` | 1,649 passed, 119 files (one entry less in the tests that go through the whole catalog) |
| Graphics tests of the kaleidoscope, Random and the settings panel | 21 passed |
| `npm run build`, `npm run build:app` | built |
| C# server with the fresh build | `/studio/kaleidoscope` and `/studio/kaleidoscope-custom` answer 200 |
| Chromium, 1200 and 390 pixels wide | 28 cards, four in Sync Audio Visual; both addresses open "Kaleidoscope" with its settings; no error, nothing wider than the window |

A preview of a link to the old address, in a chat for example, shows the site's own title and picture: the page with the texts for previews exists for the entries of the catalog only.

## Everything once more, and the packages 1.0.1 (T029)

On commit 67dbcfd; the packages and the corrected check on c7419bc, whose only difference is that check.

| Check | Result |
|---|---|
| `npm test` | 1,649 passed, 119 files |
| `dotnet test` | 488 passed, 3 skipped (ffmpeg) |
| `npm run test:gpu` | 754 passed, 33 files, 9.3 minutes, on the second run. In the first, two tests of the fractals ran out of time ("still drawing after 120000 ms"). Alone they passed twice. This change touches no code of theirs |
| `app/checks/windows.mjs`, Debug build | passed in 2 of 3 runs. In the third, "the test signal is heard as sound" saw no treble: a fresh app stalls for about a second in all at its first picture (measured in 7 of 7 starts, 0.5 to 0.7 s at once), and the signal's bright part was over by then. The check now waits for the picture; then no stall in 7 starts, 10 of 10 repeats and the whole check passed |
| "a page whose program crashed is opened again" (it timed out once in Story 1) | passed in all 4 runs, 1.8 to 2.3 s |
| `app/checks/video.mjs windows` | passed |
| `app/pack.ps1 windows` | the `.msi` (96.3 MB) and the `.zip` (121.6 MB), with FFTW and its licence, passed their checks: it starts from another folder, opens a visualization, and asks for nothing from outside |

Not tried by anyone yet: the real microphone in the installed app (T030), and the user's recording (T003, T017).
