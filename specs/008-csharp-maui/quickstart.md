# Quickstart: C# server, and apps for Windows, Android, Mac and iPhone

How to see that each story works. Rules and numbers are in [contracts/](./contracts/).

## Needed

| For | What |
|---|---|
| Server | .NET SDK 11.0.101; Node 22 for the web client |
| FFTW on Windows | Visual Studio Build Tools with C++, CMake and Ninja (the Android SDK brings both) |
| Apps | the workloads `maui-windows` and `maui-android`; JDK 21; Android platform 37, NDK 27.1, an emulator image |
| Mac and iPhone apps | a Mac with macOS 26.6 or later and Xcode 27.3; the workloads `maui-maccatalyst` and `maui-ios`; PowerShell (`dotnet tool install --global PowerShell`), CMake and Ninja. Without a Mac, GitHub's builds and checks them (`.github/workflows/app-apple.yml`) |
| By hand | a microphone, and an Android 7.0+ phone with USB debugging; for story 7 an iPhone or iPad with iOS 17 or later and an Apple account |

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

## Story 6: the Mac app

*(Stories 6 and 7 are being built. A script named here exists when its task in [tasks.md](./tasks.md) is ticked.)*

On a Mac:

```text
pwsh native/fftw/build.ps1 apple                   FFTW for both apps (once)
pwsh native/fftw/build.ps1 macos                   FFTW for the C# tests on a Mac (once)
cd web-client; npm run build:app; cd ..
dotnet build app/Maui -f net11.0-maccatalyst -t:Run
node app/checks/mac.mjs                            starts the app in check mode and presses its buttons
node app/checks/video.mjs mac                      --minute records up to the limit
pwsh app/pack.ps1 mac                              the package, already checked
```

Expected from the check: the same as for Windows, listening paused while minimised and while hidden, and every address outside the app refused by each of the three layers alone.

By hand, with the package installed on a real Mac and the network off:

1. Install it with `docs/app.md` and measure the time (goal: under 5 minutes). It starts without .NET and Xcode.
2. Press Microphone. macOS asks. Refuse, read the message, allow it in System Settings, press Try again.
3. Speak in a normal voice, in the fluid, the dunes and the kaleidoscope. **Does the picture move without shouting?** If not, say so: the microphone's mode then has to change (research R30).
4. Plug in a headset while listening, and remove it.
5. Download image, record 10 seconds of video, Export settings. The files are in Pictures, Movies and Downloads, and play or open.
6. Full screen: leave it with Esc, with the button, and with the green button of the window.
7. Minimise the window, and hide it with Cmd+H: macOS' orange microphone sign disappears, and comes back with the window. Close the window: it stays off. Click the app in the Dock: the studio is there again.
8. Save a visualization and end the app. It is there after the next start.

## Story 7: the iPhone and iPad app

On a Mac:

```text
dotnet build app/Maui -f net11.0-ios -t:Run        in a simulator
node app/checks/ios.mjs iPhone                     in a simulator of its own, which it removes again; also: iPad
node app/checks/video.mjs ios
pwsh app/pack.ps1 ios                              needs the signing identity (docs/app.md); -TestKey only to look at it
```

By hand, on a real iPhone in flight mode:

1. Install it with `docs/app.md` and measure the time (goal: under 15 minutes when Xcode is there).
2. Allow the microphone, speak in a normal voice. Refuse it (Settings, Visualization Playground), read the message, allow it, Try again.
3. Leave the app while listening: the orange sign disappears. Return: it listens again.
4. Plug in headphones or connect Bluetooth ones, and remove them. Then turn flight mode off for this step and let someone call: nothing crashes, and it listens again after the call.
5. Leave a visualization playing for five minutes without touching the phone: the screen stays on. Pause it: the screen turns off after the normal time.
6. Download image and record until the 60-second limit: both are in Photos. Write down how long saving takes (goal: under 30 seconds). Export settings: the file is in Files, in the app's folder.
7. Turn the phone sideways, with and without full screen. Nothing is hidden behind the camera or the bar at the bottom.
8. Swipe from the left edge: the app goes back to the previous page. Draw near the left edge in a visualization that reacts to the finger.
9. Install a second build with a higher version: the saved visualization is still there.
10. Note how smooth the fluid, the dunes, the kaleidoscope and the Mandelbrot set are, and how warm the phone gets.

## Story 8: the downloads

Without publishing anything:

```text
cd web-client; npm test                            also: the apps contain nothing of the section
npm run build:app                                  stops when they do
node app/release.mjs                               the list, from app/packages/; it prints the command to publish
```

With that list, `npm run dev` in `web-client/` shows the section at `/studio?view=apps`. Afterwards `git checkout web-client/src/studio/downloads.json`, unless the files are published.

By hand, after publishing (tasks T160 and T161):

1. `node app/release.mjs --check` says that every file can be downloaded.
2. Open the live website on a Windows computer: "Get the app" is in the header, and Windows comes first. Download the installer and compare its SHA-256 as the page says.
3. Install it with nothing but the page's directions, and measure the time (goal: under 5 minutes). Write down each warning that the page does not mention. Remove the app, and do the same with the ZIP.
4. The same on an Android phone with the APK: Android comes first there.
5. Open the website on an iPhone: the section says that there is no download for it.
6. In the installed apps there is no "Get the app".

## Everything

```text
dotnet test --solution BrainHarness.slnx
cd web-client; npm test                            and: npm run test:gpu
```
