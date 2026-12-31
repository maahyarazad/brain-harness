# Contract: projects, FFTW builds, deploy and packages

**Implements**: FR-002, FR-007, FR-010, FR-012, FR-025 to FR-029, FR-033 to FR-035, FR-037 to FR-039 · **Decisions**: research R3, R4, R12, R13, R22 to R26, R29, R31 to R33

## Projects

| Project | Folder | Kind | Uses |
|---|---|---|---|
| `BrainHarness.Audio` | `audio/` | library, `net11.0` | nothing |
| `BrainHarness.Server` | `server/` | web, `net11.0` | Audio |
| `BrainHarness.App.Core` | `app/Core/` | library, `net11.0` | Audio |
| `BrainHarness.App` | `app/Maui/` | MAUI, `net11.0-android` and `net11.0-windows10.0.19041.0`; on a Mac `net11.0-maccatalyst` and `net11.0-ios` | App.Core |
| `Audio.Tests`, `Server.Tests`, `App.Tests` | `tests/…/` | xunit.v3 programs | the project they test |

1. `BrainHarness.slnx` lists all of them except `app/Maui`, so the server can be built and tested without the MAUI workload. It is written by hand: `dotnet sln add` emptied such a file in a trial.
2. `global.json`:

```json
{
  "sdk": { "version": "11.0.101", "rollForward": "latestFeature" },
  "test": { "runner": "Microsoft.Testing.Platform" }
}
```

3. `Directory.Build.props`: nullable, implicit usings, warnings as errors. The target framework is set in each project. `Directory.Packages.props` holds every version (plan.md).
4. `server/BrainHarness.Server.csproj`: `EnableDefaultContentItems=false`; `media.config.jsonc` and `public/**` are copied to the output; `InvariantGlobalization=true` (also in `tests/Server.Tests`) and `ServerGarbageCollection=false`; until the switch, `DefaultItemExcludes` also contains `node_modules/**;src/**;test/**`.
5. Commands:

```text
dotnet run --project server                             the server on http://127.0.0.1:3000
dotnet test --solution BrainHarness.slnx                all C# tests
dotnet test --project tests/Server.Tests                one project
… --filter-method "*Name*"  or  --filter-class "Name"   part of it
```

6. `app/Maui` builds two systems at a time, so that nobody needs four workloads for one app: Mac and iPhone on a Mac, Windows and Android elsewhere. `-p:Apple=true` compiles the code for Mac and iPhone on Windows as well, which finds mistakes early, but no app comes out of it. `-p:Apple=false` builds for Android on a Mac.
7. `app/Maui/Platforms/Apple/` holds what the Mac and the iPhone app share (`MauiPlatformSpecificFolder`). MAUI compiles it for these two only.

## FFTW

1. `native/fftw/build.ps1 <windows|android-arm64|android-x64|apple|macos>` downloads `https://fftw.org/pub/fftw/fftw-3.3.11.tar.gz`, checks SHA-256 `5630c24cdeb33b131612f7eb4b1a9934234754f9f388ff8617458d0be6f239a1`, builds, and writes to `native/fftw/out/<target>/`. Source and output are ignored by git. It runs in Windows PowerShell and in `pwsh` on GitHub's Windows, Linux and Mac machines.
2. CMake options for all: `-DCMAKE_BUILD_TYPE=Release -DENABLE_FLOAT=ON -DBUILD_TESTS=OFF -DBUILD_SHARED_LIBS=ON`, with Ninja.

| Target | Tools | More options | Result |
|---|---|---|---|
| `windows` | Visual Studio Build Tools, found with `vswhere` | `-DENABLE_SSE=ON -DENABLE_SSE2=ON` | `fftw3f.dll`, about 0.9 MB |
| `android-arm64` | Android NDK 27.1 toolchain file | `-DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-24 -DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON` | `libfftw3f.so`, about 0.7 MB after `llvm-strip --strip-unneeded` |
| `android-x64` (emulator) | the same | `-DANDROID_ABI=x86_64`, the two SSE options and the last two above | `libfftw3f.so`, about 1.5 MB |
| `apple` (iPhone, simulator, Mac Catalyst) | a Mac with Xcode | point 8 | `fftw3f.xcframework` |
| `macos` (the server and the tests on a Mac) | the same | `-DCMAKE_OSX_DEPLOYMENT_TARGET=14.0`, for both processors | `libfftw3f.dylib` |

   Found while building: FFTW's own CMake file still names version 3.3.10, so the finished library says `fftw-3.3.10` although it is 3.3.11 (the checksum of the source proves it). It also tests SSE2 with a flag that Microsoft's x64 compiler refuses, so the Windows file has no hand-written SSE2 code; [measurements.md](../measurements.md) shows that it does not matter.
3. The Android files must have 16 KB alignment (`llvm-readelf -l`: every `LOAD` has `0x4000`).
4. Tools are looked for in the usual places and in `ANDROID_HOME`, `ANDROID_NDK_HOME`. A missing tool gives a message that names it. No path of a particular computer is written into the script.
5. `native/fftw/Fftw.targets`, imported by the server, the tests and the app, puts the right file beside the program. When it is missing, the build stops with the command to run. On Linux nothing is copied: Ubuntu's `libfftw3-single3` is used. The Mac and iPhone apps get the framework only when they are built on a Mac.
6. `-p:UseFftw=false` leaves out the file and the two FFTW classes.
7. `native/fftw/short-paths.cmake` takes the source folder out of FFTW's error texts, because it may contain the name of the person who built it. The script refuses a library that still contains it.
8. `apple` builds five libraries, each apart: the iPhone (`arm64`), the simulator and Mac Catalyst (both `arm64` and `x86_64`). `lipo` joins those of one system, and each system gets a `fftw3f.framework` with an `Info.plist`.

   | System | CMake | Name inside the file |
   |---|---|---|
   | iPhone, simulator | `-DCMAKE_SYSTEM_NAME=iOS -DCMAKE_OSX_DEPLOYMENT_TARGET=17.0`, SDK `iphoneos` or `iphonesimulator` | `@rpath/fftw3f.framework/fftw3f` |
   | Mac Catalyst | C flags `-target <processor>-apple-ios17.0-macabi`, SDK `macosx`, and an **empty** `CMAKE_OSX_DEPLOYMENT_TARGET`: CMake would otherwise name a macOS version, which contradicts the flag | `@rpath/fftw3f.framework/Versions/A/fftw3f` |

   ARM64 gets no SSE options. The script asks each library for which system it is (`vtool`), because one for macOS would look right in every other way. Every library passes the checks on functions and folder names. On another system than a Mac both targets stop at once and say so.

## Server deploy (`.github/workflows/deploy-server.yml`)

1. Starts on a push to `main` that touches `server/**`, `audio/**`, `global.json`, `Directory.*.props`, `deploy/**` or the workflow, and by hand from any branch. For a pull request that touches these, `tests/**`, `BrainHarness.slnx` or `native/fftw/Fftw.targets`, only the tests run. They have FFTW and ffmpeg there, so every test counts.
2. Test: install `libfftw3-single3` and `ffmpeg`, then `REQUIRE_NATIVE=1 dotnet test --solution BrainHarness.slnx`.
3. Ask the instance, changing nothing: `uname -m`, `free -m`, `df -h`, Ubuntu version. `x86_64` gives `linux-x64`, `aarch64` gives `linux-arm64`; anything else stops the deploy.
4. Publish: `dotnet publish server -c Release -r <rid> --self-contained -p:PublishReadyToRun=true`.
5. Upload with `rsync --delete --copy-dest=../server` to `server.next/`, so unchanged files are not sent again. Write `server.next/.env` over stdin with `umask 077`, with today's values except `FFT_BIN`.
6. Upload `deploy/swap.sh` and the unit file to `/var/www/brain-harness/deploy/`, and run the script there:

| Step | On a problem |
|---|---|
| Install `libfftw3-single3` and `ffmpeg` if missing | stop, nothing changed |
| `server.next/BrainHarness.Server --check` | stop, nothing changed |
| Start it with `PORT=3001`, ask `/health`, end it | stop, nothing changed |
| Keep the unit file as `.prev`; stop the service; `server` → `server.prev`, `server.next` → `server`; new unit; start | go back |
| `/health` on port 3000 within 30 seconds | go back: old folder, old unit, start, check, fail the deploy |

7. `/var/www/brain-harness/deploy/swap.sh --back` exchanges `server` and `server.prev` and their unit files by hand; a second time it goes forward again. A version that failed is left in `server.next`.
8. The unit runs `/var/www/brain-harness/server/BrainHarness.Server` as `ubuntu`, reads the same `.env`, and has `TimeoutStopSec=10`.
9. nginx keeps its rules. Only comments that name Node change.
10. Node, `server.prev` and `/var/www/brain-harness/fft` stay on the instance.

## App

| | Windows | Android | Mac | iPhone and iPad |
|---|---|---|---|---|
| Name | Visualization Playground | the same | the same | the same |
| Id | `space.visualizationplayground.studio` | the same | the same | the same |
| Oldest system | Windows 10 version 1809, x64 | Android 7.0 (API 24), ARM64 | macOS 14, ARM64 and x64 | iOS and iPadOS 17, ARM64 |
| Built for | `net11.0-windows10.0.19041.0`, unpackaged, `WindowsAppSDKSelfContained` | API 37, trimmed | `net11.0-maccatalyst`, oldest version 17.0, trimmed | `net11.0-ios`, oldest version 17.0, trimmed |
| Permissions | the microphone setting for desktop apps | `RECORD_AUDIO`; `WRITE_EXTERNAL_STORAGE` only up to API 28. No `INTERNET` in Release | microphone, Downloads. Hardened runtime, no sandbox | microphone, adding to Photos |
| Network | the app refuses every address (research R22) | no permission, and the same | no permission exists: three layers in the web view (research R28) | the same as on the Mac |
| Web view data | `%LOCALAPPDATA%\Visualization Playground` | the app's own storage | the web view's folder in the person's Library | the app's own storage |
| Extra needs | WebView2 Runtime (part of Windows 11) | Android System WebView 111 or later, the version Vite builds for | none: the web view is part of the system | the same |
| Without them | a page says what to install | the same | | |
| Backup | | off: what is saved in the studio is not copied to the person's Google account. "Export all" takes it along | | |

Debug builds add the emulator's `android-x64` and the **check mode** (research R24), which release builds do not contain. For the checks only: `-p:AndroidFor=android-x64` builds for one kind of processor, and `-c Release -p:Checks=true` puts the check mode into a trimmed build. `app/checks/package.mjs` refuses such a package.

| Variable (Windows: environment; Android: `adb shell am start -e NAME value`) | Effect |
|---|---|
| `BH_TONE=1000` | The microphone is replaced by a tone of 1,000 Hz. The real one is never opened |
| `BH_TONE=signal` | The same with the test signal of the recordings, once, at 22,050 Hz. Its spectra must equal `fft-512.f32` |
| `BH_FILES=<folder>` | Files are saved there instead of in the person's folders, and the clipboard (`clipboard.txt`) and the file picker (`pick.json`) are files there too |
| `BH_PORT=<number>` (Apple systems) | The app opens the check port: [app-bridge.md § Check port](app-bridge.md) |
| `BH_NO_POLICY=1` (Apple systems) | The page comes without its content security policy, so that the other two layers against the network can be tried alone |

On a Mac these are the environment of the program, in a simulator that of `xcrun simctl launch` with `SIMCTL_CHILD_` before each name.

## Packages

1. `app/pack.ps1 windows` → `app/packages/VisualizationPlayground-<version>-windows-x64.zip`, with one folder inside, and an installer with the same files, `….msi` (point 7). `app/pack.ps1 android` → `app/packages/VisualizationPlayground-<version>.apk`. The folder is ignored by git.
2. The script builds FFTW if it is missing, then always `dist-app` and `dotnet publish -c Release`, in `bin/pack/<system>/`, apart from other builds and without files for a debugger. The version comes from `app/Maui/BrainHarness.App.csproj`; Android's version number must grow with every release.
3. The signing key is made once by the owner with `keytool` and kept outside the repository. The script reads `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`, and never prints them. The build gets the password as `env:ANDROID_KEYSTORE_PASSWORD`. **Whoever loses the key cannot update the installed app.** `-TestKey` signs with the computer's key for tests; such a file is named `…-test-key.apk`.
4. A package gets into `app/packages/` only after its check. Both: FFTW and its licence inside, no key-like text (`sk-ant-`), no check mode, no folder of this computer. The APK (`package.mjs`): signed, permissions as above, 16 KB alignment. The zip (`windowsPackage.mjs`): unpacked into another folder and started with an empty `PATH`; every library that is loaded comes from that folder, Windows or WebView2; a visualization and the licences open.
5. `node app/licences.mjs` writes `app/licences.txt` from the packages that the apps are really built with, and stops at one it does not know. The studio's build puts the file into both apps, which show it under "Licences". On Windows `pack.ps1` stops when the file no longer fits.
6. `-WithoutFftw` builds without FFTW, and nothing in the package names it: the studio is built with `VITE_USE_FFTW=false`, which changes five texts and leaves out FFTW's licence. The file's name gets `-without-fftw`. A C# build warns when the studio in `dist-app` was made for the other kind.
7. The installer (`app/installer/`, WiX 5 from NuGet) installs for the current user, without administrator rights, into `%LOCALAPPDATA%\Programs\Visualization Playground`, with an entry in the Start menu. It replaces the same or an older version and refuses to go back. Removing it leaves the web view data. **Its `UpgradeCode` never changes.** `ApplicationDisplayVersion` must be three numbers, at most 255.255.65535. `installer.mjs` compares its files with the zip's; with `-TryInstall` it also installs, updates, starts and removes the app, and stops when the app is installed already.

### Mac and iPhone

1. `app/pack.ps1 mac` → `app/packages/VisualizationPlayground-<version>-mac.dmg`, for both processors, with a link to Applications. `app/pack.ps1 ios` → `app/packages/VisualizationPlayground-<version>.ipa`, ARM64 only. Both need a Mac.
2. The Mac app is signed for this computer only, unless `APPLE_SIGN_IDENTITY` names a Developer ID; `APPLE_NOTARY_PROFILE` names a stored `notarytool` profile. Without them the person allows the app once in System Settings.
3. The iPhone app needs `APPLE_SIGN_IDENTITY` and `APPLE_PROFILE`. `-TestKey` builds it without a signature, only to look at it. Certificates, profiles and passwords stay outside the repository.
4. A package counts only after `app/checks/applePackage.mjs`: the signature, exactly the permissions above, the processors, FFTW and its licence inside, no key-like text, no check mode, no folder of this computer. The Mac app is also started from the opened `.dmg`.
5. Their licences are in `app/licences.apple.txt`, written on a Mac, because the packages in them are others. The studio takes that file when it is built with `VITE_APP_SYSTEM=apple`.
6. `-WithoutFftw` works as for the others.

## Downloads

1. The files are in a release of this repository: `https://github.com/maahyarazad/brain-harness/releases/download/app-v<version>/<name>`. The address is written in one place, `web-client/src/studio/core/downloadAddress.js`.
2. The website's list is `web-client/src/studio/downloads.json` ([data-model.md § 9](../data-model.md)). Only `app/release.mjs` writes it. `[]` means that the website shows no link and no section.
3. `node app/release.mjs` takes the packages of the project's version from `app/packages/`, only those without FFTW. `--with-fftw` takes only those with it, after the decision of FR-027. A package signed with the key for tests is never taken. The script names each kind it found nothing for, and why.
4. A system with a new package gets only that; the others keep their entries. A file that is in the list of the last commit must not change: the script stops when its SHA-256 is another one.
5. It publishes nothing. It prints `gh release create …`, or `gh release upload …` when the last commit's list has files of this version.
6. `node app/release.mjs --check` downloads every file of the list and compares size and SHA-256. **Only then the list is committed**, so the website never points to a file that is not there.
7. `PUBLISH_PACKAGES` (below) stays off. It has nothing to do with the website.

## App workflow (`.github/workflows/app.yml`)

1. Runs for pull requests and pushes that touch `app/**`, `audio/**`, `native/**`, `web-client/**`, `server/media.config.jsonc` or the workflow, and by hand.
2. Jobs: `windows` on `windows-latest` and `android` on `ubuntu-latest`. Each builds FFTW (kept in a cache), runs `App.Tests` and `Audio.Tests`, builds the web part and the package. `windows` also starts the app and runs `app/checks/windows.mjs`. The workloads have the version of the owner's computer, because the licences name it.
3. **Uploading is off.** It runs only when the repository variable `PUBLISH_PACKAGES` is `yes`, which the owner sets after deciding about FFTW's licence (FR-027). The repository is public, so an uploaded package is open to anyone signed in to GitHub.
4. For a signed APK the key comes from the secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`. Without them, and always for a pull request, the APK is only built and tested, with a key for tests.

## Apple workflow (`.github/workflows/app-apple.yml`)

1. Runs for the same paths as the App workflow, also for a push to a branch `apple/…`, and by hand. GitHub offers the last only when the file is on `main`.
2. One Mac, the runner `xcode-27`. Xcode 27.3 is chosen by name, because the machine's own choice is another one, and .NET for iOS and Mac 27.3 needs exactly this version.
3. It builds FFTW (kept in a cache), runs `Audio.Tests` and `App.Tests` with `REQUIRE_NATIVE=1`, and builds the studio. Building and driving the two apps is added with tasks T128 and T138.
4. **No package is ever uploaded**, also not with `PUBLISH_PACKAGES`. Logs and pictures of a failed check may be.
