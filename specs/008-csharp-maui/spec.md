# Feature Specification: C# server, and Windows and Android apps

**Feature Branch**: `008-csharp-maui`

**Created**: 2026-12-29

**Status**: Built and checked on a computer and in the Android emulator ([measurements.md](./measurements.md) § Goals). Open are the deploy and what only the user can try, on their computer and phone: the tasks marked **(user)** in [tasks.md](./tasks.md). User Stories 6 and 7 (Mac, iPhone and iPad) were added on 2026-12-31 and are not built yet. User Story 8 (downloads on the website) was added on the same day: the section is built, and it says that the apps can't be downloaded yet until the owner copies the first package to the server.

**Input**: "Create Windows and Android Native application that manage all the FFTW and encoding inside itself using the .NET MAUI - if this change the entire application to Csharp - so change the server from Javascript and fastify to csharp using latest stable dotnet and then start implementing the native application using .NET MAUI"

## Clarifications

### Session 2026-12-29

The user gave the input above, saw the plan, and asked for the tasks without changing it. The answers below come from that plan. Those marked *assumed* were pointed out to the user but not confirmed.

- Q: What becomes C#? → A: The server, and everything the apps do with sound, files and the screen.
- Q: Are the 29 visualizations rewritten in C#? → A: No. They are drawn by JavaScript and graphics-card programs, and the apps show them in a built-in web view. *(assumed)*
- Q: What does "encoding inside itself" cover? → A: Two things. The app converts the microphone's sound itself before FFTW analyses it, without ffmpeg, and Record video makes the video file on the device. *(assumed)*
- Q: Do the apps include the chat playground? → A: No, only the studio. The chat needs the Anthropic key, which must never be inside an app. *(assumed)*
- Q: Which .NET? → A: .NET 11 (11.0.1, SDK 11.0.101), the latest stable version on 2026-12-29, supported until 2028-11-14.
- Q: Who gets the apps? → A: The user's own devices for now. Giving them to anyone else needs a decision about FFTW's licence first (FR-027). *(assumed)*
- Q: Name and icon? → A: "Visualization Playground" with a picture of the Julia set, like the website's logo. *(assumed)*

### Session 2026-12-31

The user asked for the Mac and the iPhone app: "Implement the Maui MacOs and the iOS application". Those marked *assumed* were pointed out to the user but not confirmed.

- Q: Do iPhone and Mac stay out of scope, as written on 2026-12-29? → A: No. They are User Stories 6 and 7 now. Linux, app stores and automatic updates stay out.
- Q: What is the Mac app made with? → A: The same .NET MAUI project, which builds for the Mac through Mac Catalyst. *(assumed)*
- Q: Which systems? → A: macOS 14 and later, and iOS and iPadOS 17 and later (research R25). *(assumed)*
- Q: Where is it built? → A: Only a Mac with Xcode can build these apps. GitHub offers one, free for this public repository. Which one is used is the user's decision (task T107). *(Since then: only the owner's own Mac, see below.)*

Later that day the user asked for downloads on the website: "add a section in the webclient and make sure the Maui dont get it for users to download the Windows installer or gzip files and android apk and the mac dmg". *Assumed* as above.

- Q: Does this change who gets the apps? → A: Yes. So far they were for the user's own devices; now visitors of the website get them. That makes the decision about FFTW's licence (FR-027, task T101) necessary before the first file is offered. The section can be built before it.
- Q: Which "gzip files"? → A: The Windows ZIP that `app/pack.ps1` already makes beside the installer. Windows opens it without another program, which is not so for `.gz` on Windows 10. *(assumed)*
- Q: Where are the files? → A: In a release of this public repository on GitHub. They are too large for the web client's deploy, which also deletes what it does not know. *(assumed, and changed the same day: on the owner's server, see below)*
- Q: And the iPhone? → A: Not offered. An `.ipa` runs only on devices that its profile names. The user did not ask for it either.
- Q: Does FR-001 forbid the section? → A: No. It is an addition that the user asked for; every address and answer of the server stays.

Then the user took the apps off GitHub: "remove the native build and deploy using github", and "just remove the the deploy native apps jobs and then also remove the job execution on push".

- Q: Which workflows go? → A: The two that built the apps. The deploys of the server and of the web client stay, and are started by hand. A push or a merge starts nothing.
- Q: What about pull requests? → A: They still run the tests, and deploy nothing. *(assumed)*
- Q: Who builds the apps? → A: The owner, on their own computer. For the Mac and the iPhone that must be a Mac.
- Q: And the downloads? → A: "I will copy the build by my self to the remote server - and add the Download Section to the web client". So the files are in a folder of the website's own server, beside those that the deploys replace. The section is always there, and shows what the folder's list names.
- Q: What about the apps? → A: "mak sure the download section is hidden in the native applications". They are built without it, as before (FR-036). The build and the checks of the running apps look for it.

## User Scenarios & Testing

### User Story 1 - The same website on a C# server (Priority: P1) 🎯 MVP

A visitor opens the website and notices no change. Behind it, the server is a C# program that runs FFTW itself, and the owner checks every sound setting in one commented file, as today.

**Why this priority**: The user asked for the server first, and the apps share its sound code.

**Independent Test**: Send the C# server the requests whose answers were recorded from the Node server, and compare. Then open the website on it and speak into the microphone.

**Acceptance Scenarios**:

1. **Given** the recorded requests, **When** they are sent to the C# server, **Then** every answer is the same, except for the differences listed in [server-http.md](./contracts/server-http.md).
2. **Given** a visualization from Sync Audio Visual, **When** the visitor speaks, **Then** the picture reacts as before, and no separate FFT program runs on the server.
3. **Given** a changed value in the settings file, **When** the server restarts, **Then** the new value is used, and one command shows every setting in effect.
4. **Given** a deploy whose new version does not become healthy, **When** the check fails, **Then** the previous version is running again within 30 seconds.
5. **Given** a developer adds a tool, **When** they follow the guide, **Then** one new file is enough.

---

### User Story 2 - The Windows app, offline (Priority: P2)

A person opens the app on a Windows computer without a network connection, picks a visualization, presses Microphone and speaks. The app itself records, converts and analyses the sound. They can save pictures and settings, copy a link to the website, import a settings file, and watch full screen.

**Why this priority**: It is the first real app, and most of its code is also the Android app.

**Independent Test**: Turn the network off, start the app, open Audio-reactive dunes, speak, then try each button.

**Acceptance Scenarios**:

1. **Given** no network, **When** the app starts, **Then** all 29 visualizations open and work.
2. **Given** a microphone, **When** the person presses Microphone and speaks, **Then** the picture reacts, and the panel shows about 86 spectra a second and a latency below 100 ms.
3. **Given** Windows blocks the microphone, or there is none, **Then** a message says what to do, with Try again.
4. **Given** Download image, Export settings or Download data, **Then** the file is saved in the person's own folders and the app says where.
5. **Given** Copy link, **Then** the copied link opens the same picture on the website.
6. **Given** full screen, **Then** only the picture is visible, and Esc or the button leaves it.
7. **Given** the window is minimised, **Then** listening stops, and it continues when the window is back.

---

### User Story 3 - The Android app (Priority: P3)

The same on a phone, following Android's habits.

**Why this priority**: It reuses the Windows app's code, and needs a phone for testing.

**Independent Test**: In flight mode on a real phone: open the app, allow the microphone, speak, save a picture, press Back repeatedly.

**Acceptance Scenarios**:

1. **Given** the first press on Microphone, **Then** Android asks for permission. **When** it is refused, **Then** a message explains how to allow it.
2. **Given** a dialog, the settings panel or full screen is open, **When** the person presses Back, **Then** only that closes. Otherwise Back goes to the previous page, and from the first page it leaves the app.
3. **Given** a playing visualization, **Then** the screen stays on. **When** it is paused, **Then** the phone's normal timeout applies.
4. **Given** another app is in front, **Then** the microphone is off.
5. **Given** a saved picture, **Then** it appears in the phone's gallery.
6. **Given** the installed app, **Then** Android's app details show that it has no network access.

---

### User Story 4 - Record a video in the app (Priority: P4)

A person records up to 60 seconds of a visualization. The app makes the file on the device and saves it with the person's other videos.

**Why this priority**: The studio already records in the browser. The app needs a way to hand over large files.

**Independent Test**: Record 10 seconds and 60 seconds on each system, then play the files in the system's own player.

**Acceptance Scenarios**:

1. **Given** Record video and Stop, **Then** an MP4 file is in Videos (Windows) or the gallery (Android) and plays there.
2. **Given** a long recording is being saved, **Then** the app shows how far it is.
3. **Given** too little free space, **Then** a message says so and no broken file is left behind.

---

### User Story 5 - Install the apps (Priority: P5)

The owner makes a Windows package and an Android package with one command, and installs them on devices without developer tools.

**Why this priority**: Until then the apps run only from the development computer.

**Independent Test**: Build both packages, copy them to a Windows computer and a phone that never had the tools, install and start them.

**Acceptance Scenarios**:

1. **Given** the Windows package on another computer, **When** it is unpacked and started, **Then** it runs without installing .NET.
2. **Given** a newer Android package signed with the same key, **When** it is installed, **Then** saved visualizations are kept.
3. **Given** no decision about FFTW's licence, **Then** the packages can be made and tested, and none is offered for download.

---

### User Story 6 - The Mac app (Priority: P6)

The studio as a Mac app that records, converts and analyses the sound itself, without a network, and that the owner can install.

**Why this priority**: It needs no phone and no Apple account to try, and most of its code is also the iPhone app's.

**Independent Test**: On a Mac with the network off: open the app, allow the microphone, speak, save a picture and a video, use full screen, and minimise the window.

**Acceptance Scenarios**:

1. **Given** no network, **When** the app starts, **Then** all 29 visualizations open and work.
2. **Given** the first press on Microphone, **Then** macOS asks for permission. **When** it is refused, **Then** a message says where to allow it, with Try again.
3. **Given** a voice, **Then** the picture reacts, and the panel shows about 86 spectra a second and a latency below 100 ms.
4. **Given** a picture, a video, settings or data, **Then** the file is in Pictures, Movies or Downloads, and the app says where.
5. **Given** full screen, **Then** only the picture is visible. Esc, the button and macOS's own way all leave it.
6. **Given** the window is minimised or hidden, or closed, **Then** the microphone is off. It continues when a hidden or minimised window is back.
7. **Given** the package on another Mac, **When** it is installed with the guide, **Then** it runs without .NET or Xcode.

---

### User Story 7 - The iPhone and iPad app (Priority: P7)

The same on an iPhone and an iPad, following their habits.

**Why this priority**: It reuses the Mac app's code. A real device also needs an Apple account that signs the app.

**Independent Test**: In flight mode on a real iPhone: open the app, allow the microphone, speak, save a picture and a video, turn the phone, and leave and come back.

**Acceptance Scenarios**:

1. **Given** the first press on Microphone, **Then** iOS asks for permission. **When** it is refused, **Then** a message says where to allow it.
2. **Given** a saved picture or video, **Then** it is in Photos. **Given** saved settings or data, **Then** the file is in the Files app, in the app's folder.
3. **Given** a playing visualization, **Then** the screen stays on. **When** it is paused, **Then** the normal timeout applies.
4. **Given** another app is in front, **Then** the microphone is off, and it continues when the app is back.
5. **Given** a phone call, or headphones that are plugged in or removed, **Then** the app does not crash, and it listens again afterwards.
6. **Given** full screen, also sideways, **Then** the picture uses the whole screen, and otherwise nothing is hidden behind the camera or the bar at the bottom.
7. **Given** a swipe from the left edge, **Then** the app goes back to the previous page.

---

### User Story 8 - Download the apps from the website (Priority: P8)

A visitor of the website opens "Get the app", finds the file for their system first, downloads it and installs it with the directions beside it. The apps themselves show nothing of this.

**Why this priority**: It needs finished packages. For Windows and Android they exist, so it does not have to wait for Stories 6 and 7; the Mac's file joins when it is there.

**Independent Test**: With an example list, open the section on the website in a browser that names itself Windows, Android, Mac and iPhone. Then build the studio for the apps with the same list, and find nothing of it there.

**Acceptance Scenarios**:

1. **When** a visitor opens the studio, **Then** the header has a third link, "Get the app", which leads to `/studio?view=apps`.
2. **Given** the section, **Then** Windows offers the installer and the ZIP, Android the APK and the Mac the disk image, each with version, size and oldest system. The visitor's own system comes first.
3. **Given** a system without a published file, **Then** it is not shown. **Given** no file at all, **Then** the section says that the apps can't be downloaded yet. **Given** a list that cannot be loaded, **Then** it says so and offers to try again.
4. **Given** the Windows, Android, Mac or iPhone app, **Then** there is no link, `/studio?view=apps` shows the catalog, and the app's files contain neither the section's texts nor its addresses.
5. **Given** a downloaded file, **Then** its SHA-256 is the one on the page, and the page says which warning the system shows and why.

### Edge Cases

- FFTW cannot be loaded: the server still starts, writes the reason to its log, and closes `/fft` with 1011, as today. The app says that sound analysis is missing; the other visualizations work.
- A slow visitor on `/fft`: spectra are skipped and the page is told, as today.
- The server is stopped while visitors listen: they get close code 1001, and no ffmpeg process stays behind.
- The microphone is unplugged, or Windows changes its default microphone, while listening: the app continues with the new default, or shows "lost" with Try again.
- A microphone with several channels, or 44,100, 48,000 or 96,000 Hz: converted to one channel at 22,050 Hz.
- A phone call or another app takes the microphone: the sound goes quiet, and the app does not crash.
- Windows without the WebView2 Runtime: the app explains what to install instead of showing an empty window.
- Android 7 to 9: saving a file asks for the storage permission first.
- 32-bit phones and Windows on ARM: not supported in this version.
- iOS ends the web view's program to save memory: the studio opens again, and saved visualizations are still there.
- iPhone and iPad with a system older than 17, and Macs older than macOS 14: not supported in this version.

## Requirements

### Functional Requirements

**Server (US1)**

- **FR-001**: The website, its addresses, its answers and its messages MUST stay the same, except for the differences listed in [server-http.md](./contracts/server-http.md) and [server-fft.md](./contracts/server-fft.md).
- **FR-002**: The server MUST be a C# program on .NET 11, and the Node server MUST be removed once the C# server gives the same answers.
- **FR-003**: The server MUST analyse sound with FFTW inside its own process. Its spectra MUST equal those of `fft.c` within the tolerance in [sound-library.md](./contracts/sound-library.md).
- **FR-004**: ffmpeg MUST be used only for `/fft?format=encoded`.
- **FR-005**: Every sound setting MUST be in one commented file in `server/`. The server and the apps read the same file.
- **FR-006**: `BrainHarness.Server --check` MUST show the settings in effect, without the key, and say whether FFTW, ffmpeg and the website's files were found.
- **FR-007**: A deploy MUST try the new version before the switch, and put the previous one back by itself when the new one is not healthy.
- **FR-008**: Adding a tool MUST need only one new C# file.
- **FR-009**: The README and the guides MUST describe what runs. (Today they wrongly say that the studio analyses sound in the browser.)

**Apps (US2, US3)**

- **FR-010**: One .NET MAUI project MUST build the app for 64-bit Windows 10 (version 1809) and later, and for 64-bit Android 7.0 and later.
- **FR-011**: The app MUST show the studio with all its visualizations, settings, presets, saved visualizations and texts. Texts about a browser or a server MUST be replaced by ones that are true in the app.
- **FR-012**: The app MUST work without a network and load nothing from outside. The Android release build MUST NOT ask for network access.
- **FR-013**: The app MUST capture the microphone, convert the sound and run FFTW itself, with the settings of FR-005.
- **FR-014**: Sound MUST NOT leave the device or be stored. Only "Download data" saves measurements, as on the website.
- **FR-015**: A refused, missing, busy or unplugged microphone MUST lead to a message with Try again, never to a crash.
- **FR-016**: The app MUST stop listening while it is not visible, and continue when it is visible again.
- **FR-017**: Pictures, settings and data MUST be saved in the person's own folders, and the app MUST say where.
- **FR-018**: Copy link MUST copy a link to https://visualization-playground.space.
- **FR-019**: Import MUST open the system's file picker.
- **FR-020**: Full screen MUST show only the picture.
- **FR-021**: On Android, Back MUST close what is open, then go back, then leave the app.
- **FR-022**: The screen MUST stay on while a visualization plays.
- **FR-023**: The app MUST NOT contain the Anthropic key, the chat playground or the website's Google tag.

**Video and packages (US4, US5)**

- **FR-024**: Record video MUST make the file on the device (up to 60 seconds, without sound, as on the website) and save it among the person's videos.
- **FR-025**: One command MUST make the Windows package, and one the signed Android package. The signing key MUST stay outside the repository.
- **FR-026**: The owner MUST be able to build and check both apps on their own computer. No GitHub workflow builds them.
- **FR-027**: Packages MUST NOT be offered for download until the owner has decided about FFTW's licence. The apps MUST also build without FFTW, using a plain C# FFT that gives the same numbers.
- **FR-028**: The packages MUST contain the licence texts of the libraries they include.

**Mac, iPhone and iPad (US6, US7)**

- **FR-029**: The same .NET MAUI project MUST also build the app for macOS 14 and later (Mac Catalyst, Apple and Intel processors) and for iOS and iPadOS 17 and later.
- **FR-030**: FR-011 to FR-020, FR-022 to FR-024 and FR-028 MUST hold in these apps as well. FR-021 is about Android's Back button; on an iPhone and iPad a swipe from the left edge MUST go back.
- **FR-031**: iOS and macOS have no permission that takes the network away from an app. The page's own policy, a rule in the web view that blocks every web address, and the app's check of each page change MUST do it, and the check scripts MUST prove each of them.
- **FR-032**: On a Mac, files MUST go into Pictures, Movies and Downloads. On an iPhone and iPad, pictures and videos MUST go into Photos, for which the app asks only to add, and other files into the app's folder in Files.
- **FR-033**: One command MUST make the Mac package, and one the iPhone package. Certificates, profiles and passwords MUST stay outside the repository.
- **FR-034**: The owner MUST be able to build and check both apps on their own Mac. No GitHub workflow builds them. FR-027 holds for their packages too.

**Downloads on the website (US8)**

- **FR-035**: The website MUST have a section "Get the app" at `/studio?view=apps`, linked in the header, with the Windows installer and ZIP, the Android APK and the Mac disk image. Each MUST show its version, size, oldest system, SHA-256 and how to install it.
- **FR-036**: The studio built for the apps MUST NOT contain the section, its link, its texts or its addresses, on any of the four systems. The build MUST fail when it does.
- **FR-037**: Only files that are on the server MUST be shown: the list is copied after them. Until the decision of FR-027 there is no list, and the section says that the apps can't be downloaded yet. New files MUST appear without a deploy of the website, and no deploy may remove them.
- **FR-038**: The section MUST load nothing from another server. The files come from the website's own server too. A broken or changed list MUST NOT lead to a link that points anywhere else.
- **FR-039**: A package signed with the key for tests, or one with FFTW against the decision of FR-027, MUST NOT get into the list.

### Key Entities

- **Sound settings**: sample rate, window, hop, limits and ffmpeg options. One file, read by the server and the apps.
- **Spectrum**: 257 numbers describing 23 ms of sound. About 86 are made each second.
- **Listening session**: from Microphone to Stop, with its state, counts and possible failure.
- **Message**: what the page and the app send each other.
- **Saved file**: a picture, video, settings file or data file, with its place on the device.
- **Recorded answers**: what the Node server replied, kept to test the C# server.
- **Release**: one version of the server on the instance, with the previous one beside it.

See [data-model.md](./data-model.md).

## Success Criteria

- **SC-001**: No unexplained difference between the recorded answers and the C# server's.
- **SC-002**: Every spectrum of the C# code equals `fft.c`'s within `1e-4 + 1e-6 × value`, on Windows, Linux and Android.
- **SC-003**: Ten listeners at once for a minute lose no spectrum, the 17th is refused, and memory stays within 10%.
- **SC-004**: The website is away for less than 10 seconds during the switch.
- **SC-005**: In the apps, the shown latency is below 100 ms, and 85 to 87 spectra arrive each second.
- **SC-006**: All 29 visualizations open with the network off, on both systems.
- **SC-007**: A 60-second recording is saved within 30 seconds after Stop on the user's phone, and plays.
- **SC-008**: The user installs each package in under 5 minutes with the guide.
- **SC-009**: SC-002, SC-005, SC-006 and SC-007 also hold for the Mac app and for the iPhone app.
- **SC-010**: The user installs each of the two with the guide, on the Mac in under 5 minutes, and on the iPhone in under 15 minutes when Xcode is there.
- **SC-011**: Every file downloaded from the live website has the SHA-256 shown there, and can be installed in under 5 minutes with the page's own directions.

## Assumptions

- The website's client stays JavaScript. It changes only where the app needs another version of a function or a text, and the website keeps its own.
- The existing server (EC2, nginx, systemd, GitHub workflows, domain) stays.
- The user provides an Android phone (7.0 or later) with USB debugging, says yes to installing the tools, creates the signing key, and tests with a real microphone.
- Linux apps, app stores and automatic updates are out of scope.
- For User Stories 6 and 7 the user decides which Mac builds the apps, and brings an iPhone, and an Apple account that signs the app for it.
- The Android emulator and a generated tone replace the phone and the microphone in automatic checks. They do not replace the user's own try.
