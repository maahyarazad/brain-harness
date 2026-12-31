# Measurements: C# server, and Windows and Android apps

What was measured, where, and how to repeat it. Goals: SC-001 to SC-008 in [spec.md](./spec.md).

## Goals

**Reached** means measured on this computer and in the Android emulator. No real phone, no real voice and no deployed server has been part of it yet.

| Goal | Result | Still open |
|---|---|---|
| SC-001: same answers as the Node server | reached: 17 answers differ, each in a way that the contract lists | |
| SC-002: spectra equal to `fft.c`'s within 1e-4 + 1e-6 × value | reached: at most 7.6e-6 on Windows and Linux; in both apps the test signal stays within 5.4% of what is allowed | an ARM phone (T087) |
| SC-003: ten listeners for a minute, the 17th refused, memory within 10% | reached: no spectrum lost | the server in the cloud (T050) |
| SC-004: the website is away for less than 10 seconds during the switch | **not measured**: only tried in a temporary folder with stand-ins | the deploy (T050) |
| SC-005: latency below 100 ms, 85 to 87 spectra a second | reached: median 13 to 15 ms on Windows, 15 to 81 ms in the emulator; 85.6 to 86.7 a second. Single spectra in the emulator took up to 230 ms | a real microphone (T078, T087) |
| SC-006: all 29 open with the network off | reached in the emulator, which was in flight mode. On Windows all 29 open and nothing is asked from outside, but the network was on | Windows with the network off (T078) |
| SC-007: a 60-second video is saved within 30 seconds on the phone, and plays | reached in the emulator: 4.8 s | the phone (T093) |
| SC-008: each package is installed in under 5 minutes | **not measured** | the user, with `docs/app.md` (T100) |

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

## The Windows app (Phase 5), 2026-12-30

`node app/checks/windows.mjs` on the Debug build, all 16 steps passed, with FFTW and with `-p:UseFftw=false`. A generated sound replaces the microphone.

| Check | With FFTW | Without FFTW |
|---|---|---|
| Visualizations opened without an error | 29 of 29 | 29 of 29 |
| Spectra a second (SC-005: 85 to 87) | 86.1 to 86.3 | 86.1 to 86.3 |
| Latency, median (SC-005: below 100 ms) | 13 to 15 ms, highest 40 ms | 14 to 15 ms, highest 35 ms |
| Test signal against `fft-512.f32`, largest difference | 4.6% of what is allowed | 3.1% of what is allowed |
| Requests to another address | none; a request, a new window and a page from outside are refused | the same |
| Minimised | listening pauses and goes on by itself | the same |
| The page's program crashes | the studio opens again | the same |

Bass, mid and treble stay at 0 with the steady tone: the studio reacts only to a voice, and a steady sound is background to it. The voice in the test signal brings all three to 0.99.

Also checked: closing the window while listening ends the app with code 0 (three times), settings survive a restart, the Release build starts, shows 29 cards and has no check mode in it, and without the WebView2 Runtime the app says what to install. The published folder has 303 MB.

**Speed against Edge 159** on the same computer: the same window size (1268 × 822 at 2.5), 4 seconds each, one run, Debug build. The screen shows 60 pictures a second, so more cannot be seen.

| | App: pictures a second, 95% of them within | Edge |
|---|---|---|
| Audio-reactive fluid | 60, 16.9 ms | 60, 16.8 ms |
| Audio-reactive dunes | 60, 17.0 ms | 59, 16.8 ms |
| Kaleidoscope | 60, 16.8 ms | 49.6, 33.4 ms |
| Mandelbrot set, zooming | 60, 16.8 ms | 60, 16.8 ms |

The kaleidoscope's lower number in Edge comes from a single run and was not looked into; it does not show that the app is faster.

**The kaleidoscope's first opening is slow on this computer, in the app and in the browser**: 11.8 s in the app and 12.3 s in Edge with a new profile, and the page does not answer meanwhile. The second time it takes 0.5 s and 0.2 s. Probably the graphics driver translates the shader once and keeps the result. The website has the same wait, so it is not a fault of the app.

SC-006 is half shown: nothing is asked from outside, but the network was on. T078 is done with it off, and with a real microphone.

## The Android app (Phase 6), 2026-12-30

All in the emulator, with a phone of Android 16, WebView 133 and an x64 processor, in flight mode. **No real phone yet**: that is T087.

`node app/checks/android.mjs`, 20 steps. A generated sound replaces the microphone.

| Check | Debug build | Trimmed Release build with the check mode |
|---|---|---|
| Steps passed | 20 of 20 | 20 of 20, in the second run (see below) |
| Visualizations opened without an error | 29 of 29 | 29 of 29 |
| Spectra a second (SC-005: 85 to 87) | 85.6 to 86.7 | 86.3 to 86.5 |
| Latency, median of a run (SC-005: below 100 ms) | 15 to 81 ms, highest 129 ms | 23 to 75 ms, highest 183 ms |
| Test signal against `fft-512.f32`, largest difference | 5.4% of what is allowed | the same |
| Requests to another address (SC-006) | none; a request, a new window and a page from outside are refused | the same |
| Put away, and back | listening pauses and goes on by itself | the same |
| Back | closes full screen, a dialog and the panel, then goes back, then puts the app away | the same |
| Android builds the window again (another text size) | one page, none left behind | the same |
| The page's program crashes | the studio opens again | the same |
| Page answers after the start | about 10 s | about 8 s; 15 s right after the emulator's own start |

`node app/checks/package.mjs` on the Release package, for ARM64 phones and with the key for tests:

| | With FFTW | With `-p:UseFftw=false` |
|---|---|---|
| Size | 20.2 MB | 19.8 MB |
| Permissions | 3: the microphone, storage up to Android 9, and the app's own one for its receivers; no network | the same |
| 16 KB pages | 10 libraries, all ready | 9 libraries, all ready |
| Key or check mode inside | none | none |

The script refuses the build with the check mode, as it should.

**With Android's real parts**, on the trimmed build: refusing the microphone shows what to do, and allowing it gives sound (437 and 484 spectra in about 5 s, median latency 45 and 75 ms, highest 230 ms). The emulator had no sound from the computer, so nobody has spoken into it yet. Saving, the clipboard and the file picker work. Looked at on screenshots: a camera cutout, sideways, full screen, dark mode, the keyboard, larger text, and the page that asks for a newer WebView.

**The emulator stood still twice.** Once for 43 s in the first run on the trimmed build: other programs of Android stood still too, and the last step failed because of it. In the same run, a message of a page that was being left did not arrive, which the check counted as an error; it no longer does. With a new emulator, all 20 steps passed. The other time, the app's window stood still for 11.5 s while a visualization opened. That did not come back in 13 more tries. Whether the rest of Android stood still as well was not recorded, so **the cause is not known**, and T087 should watch for it.

Not checked: Android 7 to 15 (only the image of Android 16 is installed), among them the storage permission of Android 7 to 9; phones with an ARM processor; speed on a phone.

## Video (Phase 7), 2026-12-30

`node app/checks/video.mjs windows --minute` on the Debug build, and `… android --minute` on the trimmed Release build in the emulator. All steps passed. **No real phone yet**: that is T093.

| Check | Windows | Android (emulator) |
|---|---|---|
| 10 seconds of the kaleidoscope | MP4, 10.2 MB, 1752 × 1184, 10.1 s long | MP4, 10.4 MB, 760 × 570, 9.9 s long |
| Up to the limit (SC-007: saved within 30 s) | 59.4 MB, 60.0 s long, saved in 3.8 s | 64.4 MB, 59.8 s long, saved in 4.8 s |
| A file of 60 MB with the same SHA-256 | 3.1 to 4.0 s, 14.9 to 19.5 MB/s | 4.6 to 6.9 s, 8.6 to 13.2 MB/s |
| Longest time without a new picture while it is saved | 17 to 50 ms | 67 to 117 ms |
| Cancelled in the middle, another page in the middle, left while recording | no file is left | no file is left |
| Where they are | the folder of the check | `Movies/Visualization Playground`, and Android's list of videos has them |

The files were played in the app's own web view, and ffmpeg read them too: H.264, about 27 to 29 pictures a second. Not checked: the players of Windows and Android themselves.

`window.AppFiles`, the quick way on Android, works in the trimmed Release build: no piece went through messages.

**A fault in the Windows app of Phase 5, found and mended here**: after full screen, the first time the window was minimised and brought back, it was empty (5 of 5 starts, now 0 of 5). WinUI gives the content the size of the minimised window and does not correct it. The app now does (`WindowsScreen.FillSoon`), also for a maximised window. `windows.mjs` had not seen it, because the page still believed in its old size; only the step with the crash failed now and then. It has a step of its own now, which fails on the old build, and a click that does not reach its button is an error.

## Packages (Phase 8), 2026-12-30

Made with `app/pack.ps1`, each checked by the script itself:

| | With FFTW | With `-WithoutFftw` |
|---|---|---|
| Windows zip | 121.6 MB, 834 files, 317 MB unpacked | 121.2 MB, 833 files |
| Unpacked into a folder named "studio paket ü …", started with an empty `PATH` | the page answers after 2.5 s; all 178 libraries come from the folder, Windows or WebView2 | 2.4 s, the same |
| APK for ARM64 phones | 20.4 MB | 19.9 MB |
| The APK itself in the emulator, which translates ARM programs | starts and shows the catalog | the same |
| All steps of `android.mjs`, trimmed build for the emulator's processor | see Phase 6 | passed; the test signal differs by 3.1% of what is allowed |
| Parts under "Licences" | 16 | 15, and no file of the studio names FFTW |

**An update on Android** was tried with a throwaway key: a visualization saved in version 1 is still there after version 2 was installed over it, and a package with another key is refused (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). That key is not in any finished package.

Mended on the way:

- **The Windows app's window could begin so low that its lower edge was below the screen** (2 of 3 starts on a screen of 1536 × 960). It is now moved, or made smaller, until all of it can be seen. `windows.mjs` looks for it.
- FFTW's libraries contained the folder they were built in. They were built again without it, and all tests with FFTW ran again.

`package.mjs` once did not end, after it had printed its result: Node waited for ever inside `process.exit()`. It did not come back in 12 more runs. The two package checks now end without that call. The cause is not known.

Not checked: another Windows computer, a real phone (both T100), and the workflow "App", which runs only after a push.

## The Windows installer, 2026-12-30

Made by `app/pack.ps1 windows` with WiX 5.0.2, from the same files as the zip. `-TryInstall` ran on the computer of the project, Windows 11, without administrator rights:

| Check | Result |
|---|---|
| Size | 96.3 MB; 96.0 MB with `-WithoutFftw` |
| Files, unpacked and installed | 709, each the same as in the zip |
| Installs | for the current user only (Windows Installer: "Per-User mode. No elevation is required") |
| Update from an older version | one entry stays, a file that only the older one had is gone |
| Another build with the same version number | takes the place of the first |
| An older version over a newer one | refused |
| Starts from the Start menu's entry | the page answers after 1.5 s |
| Removed | no file, no Start menu entry, no entry in the list of apps. `%LOCALAPPDATA%\Visualization Playground` is unchanged |
| Time for all of `pack.ps1 windows -TryInstall` | 174 s |

The installers ran without their window. Not checked: a double-click on the file, an update while the app is open, Windows 10, another computer, and the workflow on GitHub.

## Everything once more (T106), 2026-12-30

| Check | Result |
|---|---|
| `dotnet test --solution BrainHarness.slnx`, FFTW and ffmpeg required | 474 passed, none skipped |
| `npm test` | 1,508 passed |
| `npm run test:gpu` | 751 passed with `--maxWorkers=4`. Without that option, seven tests ran into their limit of 120 s in the only run; no picture was wrong. Probably too many files at once share the one software renderer |
| `npm run build`, `npm run build:app` | built |
| `deploy/swap.test.sh` | passed |
| `app/pack.ps1 windows`, `app/pack.ps1 android -TestKey` | made, all their checks passed |
| `windows.mjs`, `video.mjs windows` | all 18 and 5 steps passed |
| `android.mjs`, `video.mjs android` | all 20 and 6 steps passed |

Not run: the workflows "App" and "Deploy server" on GitHub, which need a push.

## The downloads from the owner's server (T182), 2026-12-31

| Check | Result |
|---|---|
| The studio for the apps, before and after the change | 81 files, every byte the same |
| The same build with the website's section left in | stops, and names three of its texts |
| `windows.mjs` | all 19 steps passed: 4 pages without a link or a text of the downloads |
| `android.mjs`, in the emulator | all 21 steps passed, the same 4 pages. In the first run "Back on the first page" failed: the check itself pressed Back at most 40 times and had opened 41 pages. It now follows the page's history |
| `npm test` | 1,571 passed |
| `npm run test:gpu`, in two halves with 2 workers each | 751 passed |
| `dotnet test --solution BrainHarness.slnx` | 488 passed, 3 skipped (no ffmpeg on this computer) |
| `npm run build`, `npm run build:app` | built |
| nginx 1.24 with the site file of `deploy/` | 120 MB arrive complete, also in two parts; a missing file gives 404, the folder itself 403; no way out of the folder was found |
| The section in Chromium: 320, 360, 720 and 1280 pixels, light and dark, each while loading, with files, without, and after a failure | nothing runs off the page, nobody else is asked, Try again works |
| `app/release.mjs` with the two Windows packages | the folder and the commands; the ZIP downloaded from the development server has the SHA-256 on the page |

Against the specification: FR-035 to FR-039 hold. SC-011 needs the live website (T180). Not checked: the server's own nginx 1.28, copying to it, and an APK signed with the owner's key.
