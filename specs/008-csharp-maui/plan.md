# Implementation Plan: C# server, and apps for Windows, Android, Mac and iPhone

**Branch**: `008-csharp-maui` | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/008-csharp-maui/spec.md`

## Summary

The Node server is replaced by an ASP.NET Core server on .NET 11 that gives the same answers and calls FFTW inside its own process. Its sound code is a small C# library, `BrainHarness.Audio`, which the apps use too. One .NET MAUI project builds the apps for Windows, Android, Mac, and iPhone and iPad. The app shows the studio, built from the same web client, in a built-in web view with files from the app itself. C# captures the microphone, converts the sound, runs FFTW and hands the spectra to the page. C# also saves files and controls the screen.

The Node server's answers are recorded before anything is removed, and the C# server is tested against the recording.

Work is split into five pull requests:

1. Server: Setup, the sound library and User Story 1.
2. App foundation and the Windows app (User Story 2).
3. Android, video and packages (User Stories 3 to 5).
4. The Mac app and the iPhone and iPad app (User Stories 6 and 7), added on 2026-12-31: research R25 to R32.
5. The downloads on the website (User Story 8), added on 2026-12-31: research R33. It can come before the fourth. Its first half came with pull request #6. The second takes the app builds off GitHub and the files to the owner's server.

## Technical Context

**Language/Version**: C# on .NET 11.0.1 (SDK 11.0.101). JavaScript stays for the web client (React 18, Vite 8, Node 22 to build it).

**Primary Dependencies** (versions checked on NuGet on 2026-12-29):

- Server: ASP.NET Core 11, `ModelContextProtocol.AspNetCore` 2.5.0, `Anthropic` 13.25.0, `NodaTime` 3.3.9
- Sound: FFTW 3.3.11, single precision (GPL; see research R4). On the server it is Ubuntu's own package.
- App: `Microsoft.Maui.Controls` 11.0.20, `NAudio.Wasapi` 3.4.0 (Windows only). On a Mac the workloads `maui-maccatalyst` and `maui-ios` with Xcode 27.3; no more packages
- Tests: `xunit.v3` 4.0.4 on Microsoft.Testing.Platform

**Storage**: None on the server. The app keeps saved visualizations in the web view's local storage, and saves files in the person's folders.

**Testing**: `dotnet test` for the C# code, Vitest for the web client, and scripts in `app/checks/` that drive the running app with a generated tone.

**Target Platform**: Ubuntu on EC2 (x64 or ARM64, read from the instance at deploy), Windows 10 1809+ x64, Android 7.0+ ARM64, macOS 14+ (ARM64 and x64, Mac Catalyst), iOS and iPadOS 17+ ARM64.

**Project Type**: Web service, web client, and a desktop and mobile app in one repository.

**Performance Goals**: 86 spectra a second for each listener; 16 listeners at once; app latency below 100 ms; the visualizations at the same speed as in the browser on the same device.

**Constraints**: The app works offline and loads nothing from outside. The Anthropic key never leaves the server. The repository is public, so nothing private is committed and packages are not uploaded before the licence decision.

**Scale/Scope**: 79 server tests to port, 29 visualizations to show, 5 web client modules with an app version.

**Unknown until the work starts**: the instance's CPU type and free memory (the first deploy step asks), and how fast the heavy visualizations run on the user's phone. For the Apple apps: everything that only a Mac can show, listed in research R32.

## Constitution Check

The constitution (`.specify/memory/constitution.md`) is still the blank template, so it sets no gates. Re-checked after design: unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/008-csharp-maui/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── server-http.md          # pages, API, MCP; accepted differences
│   ├── server-fft.md           # the /fft WebSocket
│   ├── sound-library.md        # BrainHarness.Audio and the settings file
│   ├── app-bridge.md           # messages between the page and the app
│   ├── app-web-build.md        # the studio built for the app
│   └── build-and-packages.md   # projects, FFTW builds, deploy, packages
└── tasks.md
```

### Source Code (repository root)

```text
BrainHarness.slnx                 # audio, server, app/Core and all tests (app/Maui is built on its own: it needs the MAUI workload)
global.json                       # the .NET SDK version and the test runner
Directory.Build.props             # settings for every C# project
Directory.Packages.props          # every package version
native/fftw/
├── build.ps1                     # builds FFTW for Windows and Android, and on a Mac for Apple systems
└── Fftw.targets                  # puts the right file beside each program
audio/                            # BrainHarness.Audio, used by the server and the app
├── MediaSettings.cs              # reads server/media.config.jsonc
├── ISpectrumAnalyzer.cs, Analyzers.cs, Hann.cs
├── FftwAnalyzer.cs, FftwNative.cs, ManagedAnalyzer.cs
├── SpectrumFramer.cs             # the loop of fft.c
├── StreamingResampler.cs         # the web client's resampler, in C#
└── MonoConverter.cs              # the microphone's bytes to one channel of floats
server/                           # BrainHarness.Server, in place of the Node code
├── media.config.jsonc            # every sound setting, with comments
├── Program.cs, ServerApp.cs, ServerOptions.cs, DotEnv.cs, Errors.cs, SelfCheck.cs
├── Claude/, Chat/, Api/
├── Mcp/                          # Tools/, Prompts/, Resources/: one file each
├── Fft/, Site/
└── public/boot/                  # the loading screen (unchanged)
app/
├── Core/                         # BrainHarness.App.Core: messages, listening, files; testable without a screen
├── Maui/                         # BrainHarness.App: the page, and Platforms/: Windows, Android, MacCatalyst, iOS,
│                                 #   and Apple for what the last two share
├── checks/                       # scripts that drive the running app
├── bridge-examples.json          # one example of each message, tested from both sides
├── licences.txt                  # the texts that the Windows and Android packages contain
├── release.mjs                   # collects the downloads and their list for the server, and checks them there
├── licences.apple.txt            # those of the Mac and iPhone packages
└── pack.ps1                      # makes the packages
tests/
├── Audio.Tests/, Server.Tests/, App.Tests/, Shared/
web-client/
├── vite.app.config.js, build/appBuild.js, build/checkAppBuild.js
├── scripts/                      # make the recordings that tests compare with
├── src/studio/core/host.js, wording.js    # new: what differs in the app, in the website's version
├── src/studio/components/Downloads.jsx    # only on the website, with downloads.css, core/downloadAddress.js
└── src/app/                               # the app's versions, and the bridge
deploy/swap.sh, swap.test.sh, brain-harness.service, nginx-brain-harness.conf, setup-ec2.sh
.github/workflows/deploy-server.yml, deploy-web-client.yml    # started by hand; no workflow builds the apps; deploy-fft.yml goes
```

**Structure Decision**: The server stays in `server/`, so its paths, `.env` and deploy folder stay the same. Node and C# files live there side by side until the switch, when the Node files are deleted. `app/Core` holds everything that can be tested without a screen, and `app/Maui` only what needs one of the four systems. `fft.c` stays in the repository as the reference for the recorded numbers.

## Complexity Tracking

Not needed: there are no gates to justify against.
