# Measurements: C# server, and Windows and Android apps

What was measured, where, and how to repeat it. Goals: SC-001 to SC-008 in [spec.md](./spec.md).

## Sound library (SC-002), 2026-12-30

`tests/Audio.Tests` with `REQUIRE_NATIVE=1`, 86 tests, all passed in each of the three builds. Windows 11 x64 and Ubuntu 24.04 (WSL) on the same computer, Debug builds; the Linux one self-contained.

| | Windows, FFTW 3.3.11 (own build) | Windows, `-p:UseFftw=false` | Linux, Ubuntu's FFTW 3.3.10 |
|---|---|---|---|
| Largest difference to `fft.c`, 1024/512, 86 spectra | 7.6e-6 | 7.6e-6 | 0 |
| Largest difference to `fft.c`, 512/256, 172 spectra | 5.7e-6 | 3.8e-6 | 0 |
| Resampler, largest difference to the web client | 3.0e-8 | 3.0e-8 | 3.0e-8 |
| One 512-sample spectrum | 6.6 µs | 53 to 82 µs | 12.6 µs |

Allowed: 1e-4 for spectra, 1e-6 for the resampler. The times come from Debug builds with other tests running beside them, so they only show the size: a listener needs 86 spectra a second, which is under 1% of one processor core even with the slowest of them.

The 3.0e-8 is not a difference between C# and JavaScript: the web client's own resampler differs by as much between blocks of 128 and of 1,000 samples.

## Same answers as the Node server (SC-001), 2026-12-30

`tests/Server.Tests` with `REQUIRE_NATIVE=1`: 261 tests, all passed on Windows 11 x64 and on Ubuntu 24.04 (WSL), none skipped.

- Replayed: 69 requests to pages, files and the API, 14 to `/mcp`, 55 conversations with everything sent to Claude, 214 numbers, 522 time zones at four moments.
- 17 of the answers differ in the way listed in [server-http.md](./contracts/server-http.md) § Accepted differences, and exactly in that way. Also accepted: the Cache-Control header on `/mcp`, the shorter text of other API errors in the chat, and Cuba's new time zone rules.

## Live analysis (SC-003), 2026-12-30

Same computer, Debug builds, `LONG_TESTS=1`, client and server in one process, real FFTW.

| | Windows | Linux (WSL) |
|---|---|---|
| 10 listeners with 10 tones for 60 s, 16 connected | 5,167 spectra each, none lost, each with its own tone | the same |
| 17th listener | refused with 1013 | the same |
| One listener at about ten times real time for 60 s | 782 spectra a second | 815 spectra a second |
| Memory before and after | 83 MB, 77 MB | 111 MB, 114 MB |

Not measured yet: the real server in the cloud (T050).

## The whole of Story 1 (T048), 2026-12-30

| Check | Result |
|---|---|
| C# tests: Windows and Linux, FFTW and ffmpeg required | 86 + 261 passed on each, none skipped |
| Web client: `npm test`, `npm run test:gpu`, `npm run build` | 1,422 passed, 751 passed, built |
| `deploy/swap.test.sh` | passed (Ubuntu 24.04, stand-ins for the system) |
| The published Linux server as a process | ready after 0.34 s, 80 MB; SIGTERM: listeners get 1001, exit code 0 |
| Built website on the C# server in Chromium | `/`, `/studio/julia`, `/playground` and the dunes open without errors, with the loading screen |
| Audio-reactive dunes with Chromium's fake microphone, 20 s | 86.1 spectra a second (goal: 85 to 87), no drop notice |

While the GPU tests ran beside it, the same measurement gave 84.1: the browser itself then sent only 84.6 messages a second.

## The base for the apps (Phase 4), 2026-12-30

| Check | Result |
|---|---|
| Website before and after T052 and T053 | the same 110 files, 761 texts and 82 addresses in `dist/` (names without their hashes) |
| Web client: `npm test`, `npm run test:gpu` | 1,490 passed (1,422 before, none of them edited), 751 passed |
| `npm run build:app` | clean. The nine forbidden texts are all in the website's build and none in the app's |
| `dist-app/` in Chromium with a stand-in for the app | all pictures, no error, no request to another address; link, image, settings, listening and full screen work |
| C# tests of the app's logic | 90 passed on Windows and on Linux; seven runs on Windows gave the same |
| All C# tests: `dotnet test --solution BrainHarness.slnx` | 437 passed, none skipped |

Not checked yet: the real web view, microphone and folders. They come with `app/Maui` (Phase 5).
