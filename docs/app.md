# The Windows and Android apps

The Visualization Playground as an app for each system. Both work without a network: the sound of the microphone is analysed on the device, with the same C# code and the same FFTW library as on the server. The app shows the same Studio, Library and Wiki as the website, from the same source: what is different in it, such as where the sound is analysed, is in `web-client/src/app/`. How they are made inside is in [`specs/008-csharp-maui/`](../specs/008-csharp-maui/).

| Folder | What is in it |
|---|---|
| `app/Maui/` | The app itself: window, web view, microphone, files, full screen. `Platforms/` holds what differs |
| `app/Core/` | The logic without a screen, tested by `tests/App.Tests` |
| `app/checks/` | Scripts that start an app, press its buttons and read what it saves |
| `app/pack.ps1` | Makes the packages |
| `app/installer/` | The Windows installer, made with [WiX](https://docs.firegiant.com/wix/), which comes from NuGet by itself |
| `app/licences.txt` | The licences of everything inside, which the app shows under "Licences" |
| `app/licence.fftw.txt` | FFTW's notice and the GPL. In the Windows packages it is `FFTW-LICENCE.txt`, beside `fftw3f.dll` |
| `app/release.mjs` | Writes the list of packages that the website offers |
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
app/pack.ps1 windows                        app/packages/VisualizationPlayground-1.1.0-windows-x64.msi, the installer, and .zip
app/pack.ps1 windows -TryInstall            the same, and tries the installer on this computer
app/pack.ps1 android                        app/packages/VisualizationPlayground-1.1.0.apk, signed with your key
app/pack.ps1 android -TestKey               the same without your key, only for tests
```

If Windows refuses to run the script: `powershell -ExecutionPolicy Bypass -File app/pack.ps1 windows`.

Each package is checked before it gets into `app/packages/`: what is inside, that no key and no path of your computer is in it, and for Windows that it starts from another folder and that the installer holds the same files as the zip. The program's window opens for a few seconds.

`-TryInstall` installs an older version, updates it, starts the app and removes it again. Your saved visualizations are not touched. It stops when the app is installed already: remove it first.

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
| `ApplicationDisplayVersion` | what people see, `1.1.0`, and the Windows installer | three numbers, at most `255.255.65535`. The installer replaces the same or an older version, and refuses to go back to an older one |
| `ApplicationVersion` | Android | **a whole number that must grow with every version you give to a phone** |

After an update of .NET, MAUI or another library, run `node app/licences.mjs`. It writes `app/licences.txt` and `app/licence.fftw.txt` again; `app/pack.ps1` stops when one of them no longer fits.

## Install on Windows

For Windows 10 (version 1809) or later, 64-bit. .NET is not needed.

1. Copy the `.msi` to the computer and open it. It installs for you only, without asking for an administrator, and closes when it is done.
2. Windows may say "Windows protected your PC", because the installer is not signed by a known publisher. Choose **More info**, then **Run anyway**. Do this only with a file that you made yourself, or whose SHA-256 is the one the website shows under "Get the app": `Get-FileHash <the file>` in PowerShell.
3. Open **Visualization Playground** from the Start menu.
4. For the microphone: **Settings → Privacy & security → Microphone**, turn on "Let desktop apps access your microphone".

Windows 10 may lack the WebView2 Runtime. The app then says where to get it.

**Update:** close the app and open the new `.msi`. **Remove:** Settings → Apps → Installed apps. Saved visualizations stay both times: they are in `%LOCALAPPDATA%\Visualization Playground`. Delete that folder to remove them too.

**Without installing:** the zip holds the same app. Right-click it, choose **Extract All**, put the folder where it can stay, and open `VisualizationPlayground.exe` in it. To update, close the app and replace the folder. Both ways share the saved visualizations.

## Install on a phone

For Android 7.0 or later, with a 64-bit ARM processor (almost every phone since 2017).

**By cable:** turn on **USB debugging** in the phone's developer options, then `adb install -r app/packages/VisualizationPlayground-1.1.0.apk`. `adb` is in `%LOCALAPPDATA%\Android\Sdk\platform-tools`.

**Without a cable:** copy the APK to the phone and open it. Android asks whether this source may install apps; allow it for this once.

- Since 30 September 2026, phones with Google's services in Brazil, Indonesia, Singapore and Thailand refuse apps of developers who are not registered with Google, except by cable or after a longer procedure in the settings. Google wants to extend this to all countries from 2027 ([about it](https://developer.android.com/developer-verification)). By cable it keeps working.
- "App not installed" usually means that the app on the phone has another key, for example the one for tests. Use **Export all** in "My visualizations" first, then remove the old app.

**Update:** install the new APK over the old one. Saved visualizations stay.

## Giving the apps to others

**Decided on 2026-12-31: with FFTW, under the GPL.** So each published version needs its source on GitHub, under a tag of its own, before its packages go to the server: [Releasing](#releasing). The website's section "Get the app" shows what the list `downloads.json` on the server names. Without that list it says that the apps can't be downloaded yet, even when the packages are there.

FFTW is under the GNU General Public License. On your own devices that asks for nothing. If you give the app to someone else, there are three ways (this is a summary, not legal advice). `FFTW-LICENCE.txt` in the Windows packages is needed for the second one, but does not replace offering the source:

| Way | What it means |
|---|---|
| Without FFTW | `app/pack.ps1 windows -WithoutFftw`. The FFT in C# gives the same numbers and is fast enough. Nothing of FFTW is inside |
| **With FFTW, under the GPL (chosen)** | You offer the source of the whole app under the GPL as well: `LICENSE` in the repository, the link under "Get the app", and a tag for each published version. For Windows it is unclear whether that fits Microsoft's terms for the Windows App SDK, which is in every such app |
| With FFTW, under a paid licence | From [MIT](https://tlo.mit.edu/technologies/fftw-fastest-fourier-transform-west) |

### Releasing

The website offers the files in one folder of your server, `/var/www/brain-harness/downloads/`, and their list, `downloads.json` in the same folder. You copy them there yourself: no workflow does it, and no deploy touches the folder. Visitors see a new file at once. The apps never show the section.

1. Make the packages: `app/pack.ps1 windows`, and `app/pack.ps1 android` for phones. For the APK you need [your own key](#your-signing-key-once): one with the key for tests is never offered.
2. `node app/release.mjs --with-fftw` asks the live website what it offers already, and puts the new packages and the new list into `app/packages/website/`. It says what is missing, and prints the commands for step 4.
3. To see it first: `npm run dev` in `web-client/`, then http://localhost:5173/studio?view=apps.
4. Run the printed `ssh` and `scp` commands in the project's folder, in their order, with your key's file in place of `<your-key.pem>`. **From now on everyone can download the files.** The list comes after the packages, so that the website never names a file that isn't there.
5. `node app/release.mjs --check` downloads every file from the live website and compares it.

Before step 4, the source of exactly this version must be on GitHub, because the page leads there: commit everything, make the packages from that commit, then `git tag v1.1.0` and `git push origin v1.1.0` with the version's number.

A system without a new package keeps its old one, so the Mac's file can follow later with the same steps.

**A published file never changes.** For a correction, raise both [versions](#versions) and release again; the script stops otherwise.

**Taking files back:** the list first, then the file. Whoever has downloaded it keeps it. On the server (`ssh -i <your-key.pem> ubuntu@13.63.233.210`):

```bash
cd /var/www/brain-harness/downloads
echo '[]' > downloads.json        # everything; for a single file, take its entry out with: nano downloads.json
rm VisualizationPlayground-1.1.0-windows-x64.msi
```

**Old versions** stay on the server when a new one takes their place in the list. Remove them there with `rm`, a day later, so that nobody's download breaks off. `ls -lh` shows them, and `df -h /` the free space.
