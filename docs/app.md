# The Windows and Android apps

The Visualization Playground as an app for each system. Both work without a network: the sound of the microphone is analysed on the device, with the same C# code and the same FFTW library as on the server. How they are made inside is in [`specs/008-csharp-maui/`](../specs/008-csharp-maui/).

| Folder | What is in it |
|---|---|
| `app/Maui/` | The app itself: window, web view, microphone, files, full screen. `Platforms/` holds what differs |
| `app/Core/` | The logic without a screen, tested by `tests/App.Tests` |
| `app/checks/` | Scripts that start an app, press its buttons and read what it saves |
| `app/pack.ps1` | Makes the packages |
| `app/licences.txt` | The licences of everything inside, which the app shows under "Licences" |
| `web-client/src/app/` | What the studio's page does differently in the app |

## What you need

- The [.NET SDK](https://dotnet.microsoft.com/download) in the version of `global.json`, with `dotnet workload install maui-windows maui-android` (as administrator).
- Node.js 22.15 or later. With an older one, `app/pack.ps1` borrows a newer one from npm.
- For FFTW on Windows: Visual Studio or its Build Tools with "Desktop development with C++".
- For Android: Android Studio, and in its SDK Manager the platform 37, NDK 27.1 and CMake. For the checks also an emulator.

Once, build FFTW:

```text
native/fftw/build.ps1 windows
native/fftw/build.ps1 android-arm64         phones
native/fftw/build.ps1 android-x64           the emulator
```

## Build and start

```text
cd web-client; npm ci; npm run build:app; cd ..              the studio's page; again after every change to it
dotnet build app/Maui -f net11.0-windows10.0.19041.0 -t:Run  the Windows app
dotnet build app/Maui -f net11.0-android -t:Run              the Android app, on the connected phone or emulator
```

If the Android build doesn't find its tools, add `-p:AndroidSdkDirectory=<folder>` and `-p:JavaSdkDirectory=<folder>`. The second is a JDK 21, for example `C:\Program Files\Android\Android Studio\jbr`.

## Check mode

```text
dotnet test --solution BrainHarness.slnx    the logic, without a window
node app/checks/windows.mjs                 the Debug app on Windows
node app/checks/android.mjs                 the Debug app in the emulator, which it starts when none runs
node app/checks/video.mjs windows           recording and saving videos; also: android
```

The scripts replace the microphone by a generated tone and use a folder of their own. Your microphone, your files and your saved visualizations are not touched. The app's window is on the screen meanwhile. A Release build doesn't contain the check mode.

## Make the packages

```text
app/pack.ps1 windows                        app/packages/VisualizationPlayground-1.0.0-windows-x64.zip
app/pack.ps1 android                        app/packages/VisualizationPlayground-1.0.0.apk, signed with your key
app/pack.ps1 android -TestKey               the same without your key, only for tests
```

If Windows refuses to run the script: `powershell -ExecutionPolicy Bypass -File app/pack.ps1 windows`.

Each package is checked before it gets into `app/packages/`: what is inside, that no key and no path of your computer is in it, and for Windows that it starts from another folder. The program's window opens for a few seconds.

### Your signing key (once)

Android installs an update only when it is signed with the same key as the app on the phone.

> **Keep the key and its password safe, in two places. Without them you can't update the installed app any more:** you would have to remove it, and with it everything saved in it.

Make the key outside this folder. `keytool` asks for a password; use one that you don't use elsewhere:

```powershell
& "$env:ProgramFiles\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -alias studio -keyalg RSA -keysize 4096 -validity 10000 -keystore "$HOME\Documents\visualization-playground.keystore"
```

It asks for a name too, which everyone who gets the app can read. "Visualization Playground" is enough.

Before `app/pack.ps1 android`, in the same window:

```powershell
$env:ANDROID_KEYSTORE = "$HOME\Documents\visualization-playground.keystore"
$env:ANDROID_KEY_ALIAS = "studio"
$env:ANDROID_KEYSTORE_PASSWORD = [Net.NetworkCredential]::new("", (Read-Host "Password" -AsSecureString)).Password
```

They are forgotten when the window closes. The password appears in no command and no log.

### Versions

In `app/Maui/BrainHarness.App.csproj`:

| Setting | For | Rule |
|---|---|---|
| `ApplicationDisplayVersion` | what people see, `1.0.0` | as you like |
| `ApplicationVersion` | Android | **a whole number that must grow with every version you give to a phone** |

After an update of .NET, MAUI or another library, run `node app/licences.mjs`. It writes `app/licences.txt` again; `app/pack.ps1` stops when the file no longer fits.

## Install on Windows

For Windows 10 (version 1809) or later, 64-bit. .NET is not needed.

1. Copy the zip to the computer. Right-click it, choose **Extract All**, and put the folder where it can stay, for example in `Documents`.
2. Open `VisualizationPlayground.exe` in the folder.
3. The first time, Windows says "Windows protected your PC", because the program is not signed by a known publisher. Choose **More info**, then **Run anyway**. Do this only with a zip that you made yourself.
4. For the microphone: **Settings → Privacy & security → Microphone**, turn on "Let desktop apps access your microphone".

Windows 10 may lack the WebView2 Runtime. The app then says where to get it.

**Update:** close the app and replace the folder. Saved visualizations stay: they are in `%LOCALAPPDATA%\Visualization Playground`. To remove everything, delete both folders.

## Install on a phone

For Android 7.0 or later, with a 64-bit ARM processor (almost every phone since 2017).

**By cable:** turn on **USB debugging** in the phone's developer options, then `adb install -r app/packages/VisualizationPlayground-1.0.0.apk`. `adb` is in `%LOCALAPPDATA%\Android\Sdk\platform-tools`.

**Without a cable:** copy the APK to the phone and open it. Android asks whether this source may install apps; allow it for this once.

- Since 30 September 2026, phones with Google's services in Brazil, Indonesia, Singapore and Thailand refuse apps of developers who are not registered with Google, except by cable or after a longer procedure in the settings. Google wants to extend this to all countries from 2027 ([about it](https://developer.android.com/developer-verification)). By cable it keeps working.
- "App not installed" usually means that the app on the phone has another key, for example the one for tests. Use **Export all** in "My visualizations" first, then remove the old app.

**Update:** install the new APK over the old one. Saved visualizations stay.

## Giving the apps to others

**Not decided yet. Until then the packages are for your own devices.**

FFTW is under the GNU General Public License. On your own devices that asks for nothing. If you give the app to someone else, there are three ways (this is a summary, not legal advice):

| Way | What it means |
|---|---|
| Without FFTW | `app/pack.ps1 windows -WithoutFftw`. The FFT in C# gives the same numbers and is fast enough. Nothing of FFTW is inside. **The simplest way** |
| With FFTW, under the GPL | You offer the source of the whole app under the GPL as well. For Windows it is unclear whether that fits Microsoft's terms for the Windows App SDK, which is in every such app |
| With FFTW, under a paid licence | From [MIT](https://tlo.mit.edu/technologies/fftw-fastest-fourier-transform-west) |

### GitHub

The workflow "App" (`.github/workflows/app.yml`) builds and tests both apps, and **offers no download**. This repository is public: anyone signed in to GitHub could take what a workflow offers. After your decision, in **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Variable | `PUBLISH_PACKAGES` | `yes` turns the downloads on, **with FFTW inside**. For packages without it, add `-WithoutFftw` to the two `app/pack.ps1` lines in the workflow first |
| Secret | `ANDROID_KEYSTORE_BASE64` | the key file as text: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("<the file>"))` |
| Secret | `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` | as above |

Without the secrets the APK is built with a key for tests and not offered.
