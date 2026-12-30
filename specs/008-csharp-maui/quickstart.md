# Quickstart: C# server, and Windows and Android apps

How to see that each story works. Rules and numbers are in [contracts/](./contracts/).

## Needed

| For | What |
|---|---|
| Server | .NET SDK 11.0.101; Node 22 for the web client |
| FFTW on Windows | Visual Studio Build Tools with C++, CMake and Ninja (the Android SDK brings both) |
| Apps | the workloads `maui-windows` and `maui-android`; JDK 21; Android platform 37, NDK 27.1, an emulator image |
| By hand | a microphone, and an Android 7.0+ phone with USB debugging |

Installing the SDK and the workloads changes the computer and asks for administrator rights, so the user says yes first.

## Story 1: the server

```text
native/fftw/build.ps1 windows                      FFTW for this computer (once)
dotnet run --project server -- --check             the settings, FFTW and the website's files
cd web-client; npm run build; cd ..
dotnet run --project server                        http://127.0.0.1:3000
dotnet test --solution BrainHarness.slnx           all C# tests, with the recorded answers
```

Expected: `--check` ends with code 0 (on a computer without ffmpeg it says so and ends with 1). All tests pass; those that need ffmpeg are skipped where it is missing, and run on GitHub.

By hand:

1. Open `/studio/audio-dunes`, press Microphone, speak. The sand reacts. The panel shows about 86 responses a second.
2. Open `/playground` with a key in `server/.env`. Ask "What time is it in Dubai, and what is 2 + 3?". Two tools run.
3. Change `limits.maxConnections` to 1 in `server/media.config.jsonc`, restart, and press Microphone in two tabs. The second says that the server is busy. Change it back.
4. After the deploy: the website works, `systemctl status brain-harness` shows the C# program, and no `fft` process runs while someone listens.
5. Going back works: `/var/www/brain-harness/deploy/swap.sh --back` on the instance, then forward again with the workflow.

## Story 2: the Windows app

```text
cd web-client; npm run build:app; cd ..
dotnet build app/Maui -f net11.0-windows10.0.19041.0 -t:Run
node app/checks/windows.mjs                        starts the app in check mode (generated tone, own folder) and presses its buttons
```

Expected from the check: 85 to 87 spectra a second, the highest value at the tone's place, latency below 100 ms, the test signal's spectra equal to the recorded ones and its voice heard, a saved picture on disk, full screen on and off, listening paused while minimised, 29 visualizations opened without an error. The program is `VisualizationPlayground.exe`; another build of it can be given as an argument.

By hand, with the network off:

1. Press Microphone and speak, in the fluid, the dunes and the kaleidoscope.
2. Turn off "Let desktop apps access your microphone" in Windows' settings, press Microphone: the message says where to allow it. Turn it on, press Try again.
3. Unplug a USB microphone while listening.
4. Download image, Export settings, Import, Download data, Copy link. Open the copied link in a browser.
5. Full screen, Esc. Minimise the window: Windows' microphone sign disappears, and comes back.

## Story 3: the Android app

```text
native/fftw/build.ps1 android-arm64                once; android-x64 for the emulator
dotnet build app/Maui -f net11.0-android -t:Run    on the connected phone or emulator
node app/checks/android.mjs                        the same check in the emulator, which it starts when none runs
node app/checks/package.mjs --test-key             reads the Release package: permissions, FFTW, no key, no check mode
```

By hand, on the phone in flight mode:

1. Allow the microphone, speak. Refuse it (after removing the permission), read the message, allow it, Try again.
2. Press Back with a dialog open, with the settings panel open, in full screen, in a visualization, on the first page.
3. Leave the app while listening: Android's microphone sign disappears. Return: it listens again.
4. Turn flight mode off for this step and let someone call while the app listens: the picture gets quiet, nothing crashes, and it reacts again after the call.
5. Leave a visualization playing for five minutes without touching the phone: the screen stays on.
6. Download image: it is in the gallery.
7. Turn the phone sideways. Nothing is hidden behind the camera hole or the bars.
8. Note how smooth the fluid, the dunes, the kaleidoscope and the Mandelbrot set are.

## Story 4: video

```text
node app/checks/video.mjs windows                  records 10 seconds, plays the file, saves 60 MB, cancels in the middle
node app/checks/video.mjs android                  the same in the emulator
```

With `--minute` they also record up to the limit.

On both systems, by hand:

1. Record 10 seconds and Stop. The file plays in the system's own player.
2. Record until the 60-second limit. The progress is shown. Write down how long saving takes (goal: under 30 seconds on the phone).
3. Leave the visualization while recording: no file appears.

## Story 5: packages

```text
app/pack.ps1 windows
app/pack.ps1 android                               needs the signing key (docs/app.md); -TestKey makes one only for tests
```

The packages are in `app/packages/`, already checked.

1. Unpack the zip on another Windows computer without .NET. Start the program.
2. Copy the APK to the phone, install, save a visualization. Install a second build with a higher version: the saved visualization is still there.
3. Open "Licences" in both.
4. On GitHub, the workflow "App" is green and offers no download.

## Everything

```text
dotnet test --solution BrainHarness.slnx
cd web-client; npm test                            and: npm run test:gpu
```
