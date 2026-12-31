# Research: C# server, and Windows and Android apps

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-29

Everything marked **tested** was compiled and run in throwaway projects with SDK 11.0.101 before these documents were written. Nothing was installed on the computer, and the microphone was never opened. The code that worked is in [section "Code that was tested"](#code-that-was-tested).

## R1. The server is ASP.NET Core on .NET 11

**Decision**: Minimal APIs on .NET 11 (SDK 11.0.101), one web project in `server/`.

**Rationale**: .NET 11 is the latest stable version and is supported until 2028-11-14 ([policy](https://dotnet.microsoft.com/en-US/platform/support/policy/dotnet-core)). The app needs .NET 11 too, because .NET MAUI 11 does.

**Alternatives considered**: .NET 10, the other supported version: older, and one more SDK to keep. A separate folder such as `server-cs/`: it would change the deploy paths and the place of `.env` for no gain.

## R2. Record the Node server first, replace it later

**Decision**: A script asks the Node server the questions that matter and saves its answers under `tests/Server.Tests/Recorded/`. The C# tests replay them. The Node code is deleted only when every replay passes.

**Rationale**: "Nothing changes for visitors" can then be checked rather than believed. A trial run on 2026-12-29 already found details no test covers today, such as the exact error texts and the content type of scripts (R11).

**Alternatives considered**: Porting only the 79 tests: they miss those details.

## R3. FFTW runs inside the process, behind an interface

**Decision**: C# calls FFTW 3.3.11 (single precision) directly through P/Invoke. `ISpectrumAnalyzer` hides it, and a plain C# FFT implements the same interface.

**Rationale**: **Tested** against the recording of `fft.c` (86 spectra of 513 values): both are within the tolerance. The largest difference with FFTW was 7.6e-6. FFTW took 3.7 µs per 512-sample spectrum and the C# FFT 14.7 µs, with no memory allocated. At 86 spectra a second either is a tiny part of one processor core. One process per listener disappears, and with it the Deploy FFT step.

FFTW's planner is not thread-safe, so making and destroying plans is behind one lock. Running a plan is safe from any thread when each session has its own.

**Alternatives considered**: Keeping `fft.c` as a program: impossible inside an Android app. A ready-made C# wrapper: more code to trust for five functions.

## R4. FFTW's licence decides who may get the apps

**Decision**: Use FFTW, as the user asked, and keep a build without it (`-p:UseFftw=false`). No package is offered until the owner decides. *(At first GitHub built them too. Since 2026-12-31 only the owner does.)*

**Rationale**: FFTW is under the GNU GPL ([licence](https://fftw.org/doc/License-and-Copyright.html)). On the owner's server and own devices that asks for nothing. Giving the app to others would mean offering the whole app's source under the GPL as well, and for Windows it is unclear whether that fits the terms of the [Windows App SDK](https://www.nuget.org/packages/Microsoft.WindowsAppSDK/2.7.2/License), which every MAUI app contains. The way out is a paid licence from [MIT](https://tlo.mit.edu/technologies/fftw-fastest-fourier-transform-west) or the build with the C# FFT. This is a summary, not legal advice.

**Alternatives considered**: Another FFT library under a free licence (PFFFT, KissFFT): the C# FFT already gives the same numbers with nothing to build.

## R5. One settings file, JSON with comments

**Decision**: `server/media.config.jsonc`, read by the server and packed into the apps.

**Rationale**: The user wants to check every setting in one commented file in the server. C# reads JSON with comments directly (**tested**), and the name ending `.jsonc` keeps editors from marking the comments as errors. In development the server reads the file in `server/` itself, so a change needs only a restart (**tested**: a web project runs in its own folder).

**Alternatives considered**: `appsettings.json`: mixed with framework settings. A C# file: a change would need a new build.

## R6. How a `/fft` connection works in C#

**Decision**: Each connection has a receiving loop, which analyses PCM as it arrives, and a sending loop fed by a queue. Everything that ends a connection (idle, shutdown, a full message, a failure) asks the sending loop to close it.

**Rationale**: In .NET, cancelling a pending `ReceiveAsync` breaks the connection without a close code. The page would then show "connection lost" instead of reconnecting quietly after "idle". Asking the sending loop to call `CloseOutputAsync` sends the right code. **Tested**: codes 1000, 1001, 1007, 1008, 1009, 1011 and 1013 with their reasons arrive at a client.

**Alternatives considered**: SignalR: it changes the protocol, and the web client would have to change.

## R7. ffmpeg stays on the server, for one case

**Decision**: ffmpeg runs only for `/fft?format=encoded`, one process per such connection, with today's options.

**Rationale**: The studio never uses that address. It is kept because the address exists and its tests exist. The apps need no ffmpeg: their microphone gives raw sound, and the web view encodes the video (R20).

## R8. Claude through the official C# SDK, with raw JSON

**Decision**: The `Anthropic` package 13.25.0. Requests are built as JSON and passed with `MessageCreateParams.FromRawUnchecked`; answers are read from `RawData`.

**Rationale**: The chat returns Claude's message blocks to the browser and gets them back in the next request. They must survive unchanged, including blocks the SDK does not know. **Tested** with a fake API: unknown blocks, signatures and special characters pass through untouched, the beta header and `fallbacks` are sent, and each error has its own exception type.

**Alternatives considered**: The SDK's typed messages: they could drop unknown fields. Plain `HttpClient`: loses the SDK's retries and error types.

## R9. MCP through the official C# SDK

**Decision**: `ModelContextProtocol.AspNetCore` 2.5.0, without sessions, as today. Tools, prompts and resources are found by their attributes, so a new one is a new file.

**Rationale**: **Tested**: names, titles, descriptions, defaults, allowed values and minimum lengths appear in the schema, and the playground can use an in-memory client. Two gaps are filled by our own code:

- The SDK does not check arguments. A filter around every tool call does, with today's texts.
- It answers GET and DELETE on `/mcp` with its own text. Two extra routes give today's JSON body.

## R10. Dates and numbers read as they do in JavaScript

**Decision**: `NodaTime` for time zones, a short table for abbreviations, and a small function for number text.

**Rationale**: `get_time` and `add` are read by people and by Claude. JavaScript writes `PST` for Los Angeles but `GMT+4` for Dubai, and C# has no such rule built in. C# writes `1E+21` and `-0` where JavaScript writes `1e+21` and `0`. NodaTime also knows old names such as `US/Pacific`, independent of the operating system. The recording holds every time zone's text.

## R11. Pages and files

**Decision**: Two small routes that follow `server/src/routes/site.js`, and scripts sent as `application/javascript`.

**Rationale**: ASP.NET Core sends scripts as `text/javascript` by default. nginx compresses only `application/javascript`, so the site would have become slower without anyone noticing.

## R12. Tests

**Decision**: `xunit.v3` 4.0.4 on Microsoft.Testing.Platform, switched on in `global.json`. Server tests start the real server on a free port.

**Rationale**: **Tested**. With this version, `dotnet test` in its old mode stops with an error on .NET 10 and later. The switch is all it needs. A real server also covers WebSockets and close codes. No other test package is needed.

A test that needs FFTW or ffmpeg is skipped when it is missing, and fails when `REQUIRE_NATIVE=1` is set, as today.

## R13. Deploy: try, switch, go back by itself

**Decision**: GitHub publishes a self-contained server for the instance's CPU type, uploads it beside the running one, checks it on port 3001, then switches. If `/health` does not answer, a script puts the old folder and service file back.

**Rationale**: This deploy changes the language of the running program, so going back must be easy. Self-contained means that nothing but FFTW and ffmpeg has to be installed on the instance. **Tested**: 108 MB for Linux x64, published in 21 seconds. Node and the old FFT program stay on the instance, so reverting the pull request also works.

**Alternatives considered**: Docker: a new thing to install and learn, for one program. Two instances behind a load balancer: more cost than ten seconds of interruption justify.

## R14. The app shows the studio in a web view

**Decision**: .NET MAUI 11 with `HybridWebView`, showing the built web client from the app's own files.

**Rationale**: The 29 visualizations are JavaScript and GPU programs with about 1,000 tests. Rewriting them in C# would take months and give a different picture. **Tested** in the Android emulator (Android 16, WebView 133): the built studio runs from local files without network permission, with WebGL 2, workers, local storage and compression. The microphone, the conversion, FFTW, files and the screen are C#, which is what "inside itself" asks for.

**Alternatives considered**: Drawing in C# with SkiaSharp or Silk.NET: see above. Blazor: it would put a third way of building pages between C# and JavaScript.

## R15. The app's differences are whole modules, swapped when building

**Decision**: A second Vite configuration builds the studio for the app. A small plugin replaces five modules with app versions that export the same names: `core/host.js` (files, clipboard, links), `core/wording.js` (texts), `core/fullscreen.js`, `audio/audioSession.js`, and the chat playground (`App.jsx`), which becomes an empty page.

**Rationale**: The website's code stays free of "if app". A test compares the exports of each pair. **Tested** with Vite 8: modules are swapped by their path, and the chat and the microphone worklet disappear from the build, which takes 3 seconds. The build stays in production mode: about 19 modules add test hooks in any other mode, so Vite's `--mode app` would be wrong.

## R16. Messages between page and app

**Decision**: Text messages with JSON, through `HybridWebView`'s raw messages. Spectra travel as base64url. See [app-bridge.md](./contracts/app-bridge.md).

**Rationale**: **Tested** in the emulator:

| What | Result |
|---|---|
| 86 spectra a second to the page | 344 of 344 arrived, 3 ms median |
| Largest message | 4 MB arrived whole |
| Files from the page, raw messages | 2.8 MB/s |
| Files from the page, small Android interface | 15.5 MB/s |

Raw messages are URL-encoded by MAUI, so any character survives. `InvokeDotNet` puts plain JSON into an HTTP header on Android, so it is not used. A 60-second video is up to 60 MB. That would take about 26 seconds with raw messages and 12 with the interface, so Android gets the interface for large files (User Story 4).

## R17. The app's session keeps its own small clock

**Decision**: `web-client/src/app/nativeSession.js` does not use `syncClock.js`. The app sends the capture time with every message, and the latency is the time since then.

**Rationale**: `syncClock.js` maps positions in a stream to the browser's audio clock. It keeps a list of anchors and searches all of it for every spectrum, which is fine for a few pauses but not for a correction in each message. The page and the app share the system's clock, so a subtraction is enough and cannot drift.

## R18. The microphone on Windows

**Decision**: `NAudio.Wasapi` 3.4.0 (MIT): shared mode, event-driven, raw mode when the device has it, following Windows' default microphone.

**Rationale**: Raw mode turns off noise suppression and automatic gain, like the website's microphone settings. Its event gives the capture time of each block. **Tested**: it compiles for .NET 11 and finds the default microphone. Version "22.0.0" on NuGet is an unlisted mistake, so the version is pinned.

**Alternatives considered**: Calling WASAPI directly: about 300 lines of COM code. `getUserMedia` in the web view: then the sound would not be handled by the app itself.

## R19. The microphone on Android

**Decision**: `AudioRecord` with the source `VoiceRecognition`, one channel, float, 48,000 Hz.

**Rationale**: Android's [compatibility rules](https://source.android.com/docs/compatibility/16/android-16-cdd) ask phones to give this source without noise reduction or automatic gain, and about 18 dB louder than `Unprocessed` for the same sound (−22 dBFS for 90 dB, against −36 dBFS for 94 dB). The studio ignores sounds below −45 dBFS, so the quieter source could miss a normal voice. `Unprocessed` is also optional for phones.

## R20. Video is recorded by the web view

**Decision**: Keep the studio's recorder (`MediaRecorder`, MP4 first) and add only the saving.

**Rationale**: The web view encodes on the device with the system's encoder. **Tested**: MP4 with H.264 records in the Android emulator's web view and in Edge, whose engine WebView2 uses. It has no sound, as on the website.

**Alternatives considered**: ffmpeg inside the app: about 30 MB more, a second GPL or LGPL question, and the frames would first have to leave the graphics card.

## R21. Full screen, Back and saving are done by the app

**Decision**: The page puts a class on the picture, and the app hides the window frame or the system bars. Android's Back button first asks the page. Files go to the system's own folders.

**Rationale**: Android's web view offers no full screen, no file chooser and no downloads to a MAUI app, so the page alone cannot do these. Using the same way on Windows keeps one path to test. In MAUI 11 a page that overrides `OnBackButtonPressed` receives every press (read in the source of version 11.0.20).

## R22. The app cannot reach the network

**Decision**: Three layers: no `INTERNET` permission in the Android release build, a content security policy in the app's page, and a handler that refuses every request that is not for the app's own files.

**Rationale**: "Offline" becomes a property that can be checked. The studio loads nothing from outside today, and uses no `eval`. The Google tag of `index.html` is left out.

## R23. Packages

**Decision**: Windows: a zip with an unpackaged, self-contained program for x64. Android: a signed APK for ARM64.

**Added on 2026-12-30**: An installer (`.msi`) with the same files as the zip, made with WiX 5. The .NET SDK builds it, with nothing to install. Inno Setup would have been a program to install on every computer that packs. From version 6 on, WiX asks some users who earn money with their software for a [fee](https://docs.firegiant.com/wix/osmf/).

**Rationale**: Both install without a store account. An MSIX package would need a certificate that other computers trust. Windows may show its "unknown publisher" warning on other computers, and Android asks to allow installing from the file. From 2027 Google also asks developers to [register](https://developer.android.com/developer-verification) for installs outside the store, country by country, but installing with USB debugging stays possible.

FFTW is built for Android with 16 KB pages, which Android 15 and later need on some devices.

## R24. Checking without a phone or a microphone

**Decision**: Debug builds can replace the microphone with a generated tone. Scripts in `app/checks/` start the app, press its buttons through the web view's debugging port, and read the numbers it shows. Android runs in the emulator.

**Rationale**: The whole chain (convert, FFTW, bridge, picture, files) can then be tested automatically. The real microphone and the real phone stay the user's test.

## R25. Mac, iPhone and iPad: what builds them, and for which systems

*(R25 to R32 were added on 2026-12-31. No Mac was used: they come from Apple's, Microsoft's and GitHub's sources, at the versions named. What only a Mac can show is in R32.)*

**Decision**: The project `app/Maui` also builds `net11.0-maccatalyst` and `net11.0-ios`, with the workloads `maui-maccatalyst` and `maui-ios` of the set 11.0.101.2, Xcode 27.3, and the oldest systems macOS 14 (Mac Catalyst 17.0) and iOS 17.0.

**Rationale**: The workload set of the owner's computer contains .NET for iOS and Mac 27.3.11109, which [requires Xcode 27.3](https://github.com/dotnet/macios/releases/tag/dotnet-11.0.1xx-xcode27.3-11109), and that needs macOS 26.6 or later. The same source sets the oldest systems to iOS 15.0 and Mac Catalyst 17.0. The studio's build needs Safari 16.4, so iOS 15 would not show it. With 17.0 both apps share one level, and `AVAudioApplication` is there without a second way.

What both apps share is in `Platforms/Apple/`. MAUI 11.0.20 has an item for such folders, `MauiPlatformSpecificFolder`; tried with its own rules, the folder is compiled for iOS and Mac Catalyst only.

Apple's tools run only on a Mac. On Windows the C# code of both apps can still be compiled, which finds most mistakes early.

**Alternatives considered**: An app for the Mac's own window system (AppKit): MAUI has no such target, so it would be a second app. Running the iPad app on a Mac: only on Apple processors and only from the store.

## R26. A Mac for building: the owner's, or GitHub's

*(No longer used since 2026-12-31: the user removed the app builds from GitHub, so only the owner's own Mac is left. The rest is kept as it was found.)*

**Decision**: Every step works on both. The workflow uses GitHub's runner `xcode-27`.

**Rationale**: Standard runners are [free and unlimited for public repositories](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). The image `xcode-27` had macOS 27.0.1, Xcode 27.1 (chosen by default) up to 27.3, .NET SDK 11.0.101, Node 24, PowerShell 7.6, CMake and Ninja on [2026-12-31](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md). So the scripts stay PowerShell, and Xcode 27.3 must be chosen by name.

A workflow can be started by hand only when it is on the main branch. Until then a push to a branch named `apple/…` starts it.

GitHub's Mac cannot show how the app feels, has no microphone, and cannot reach a phone. It proves the build, the page, the numbers and the files.

## R27. The page's address is another one on Apple systems

**Decision**: `PageAddresses` takes the address from the system: `app://0.0.0.1/` on iOS and Mac, `https://0.0.0.1/` elsewhere.

**Rationale**: Read in MAUI 11.0.20 (`HybridWebViewHandler.cs`): WebKit does not let an app answer `https`, so MAUI uses the scheme `app`. Today's code would refuse every page there. In WebKit's source a scheme that the app answers itself counts as trustworthy (`SecurityOrigin.cpp`), so `crypto.subtle` works, and `'self'` in the page's policy fits it (`ContentSecurityPolicySourceList.cpp`).

## R28. Keeping the network out on Apple systems

**Decision**: Three layers: the page's policy, a `WKContentRuleList` that blocks `^https?://` and `^wss?://` (two rules, because these patterns know no "or"), and a `WKNavigationDelegate` that allows only the app's own address. New windows and the page's own microphone are refused in the `WKUIDelegate`.

**Rationale**: `WebResourceRequested` reports only `app` addresses there, so the 403 of Windows and Android cannot exist. A refused request fails instead. MAUI's handler sets neither delegate in 11.0.20, so the app may set its own.

## R29. FFTW for Apple systems

**Decision**: One `fftw3f.xcframework` with dynamic frameworks for the iPhone (ARM64), the simulator and Mac Catalyst (both ARM64 and x64), and a plain `libfftw3f.dylib` for the C# tests on a Mac. `NativeReference` with `Kind=Framework` puts it into the app.

**Rationale**: The library is then loaded by name, as on the other systems, and `FftwNative` keeps its way of finding functions and `fftwf_version`. iOS allows a dynamic library only as a framework inside the app. A static library would need another kind of import, and the linker would drop what no native code calls.

**Found while writing the script**: CMake does not know Mac Catalyst. With the SDK alone it names a macOS version by itself, against the compiler's flag for Mac Catalyst. It leaves that out only when the SDK is named and `CMAKE_OSX_DEPLOYMENT_TARGET` is given as empty (read in `Darwin-Initialize.cmake` of CMake 3.22 and 4.5.1). The result is checked with `vtool`, because a library for macOS looks right until an app tries to load it.

**Alternatives considered**: Homebrew's FFTW for the tests: one more thing to install, in another version.

## R30. The microphone on Apple systems

**Decision**: `AVAudioEngine` with an `AVAudioSinkNode`, at the device's own rate and with a wish for 5 ms blocks. The session's category is Record, its mode Measurement. The callback only copies into a ring of memory made beforehand; a thread of the app's own does the rest.

**Rationale**: Measurement asks for the least processing by the system, like raw mode on Windows. A tap on the input is the usual way, but people report blocks of about 100 ms from it ([one report](https://developer.apple.com/forums/thread/797033)), which alone would miss SC-005. The sink's callback runs on the system's sound thread, where waiting is not allowed. Its time stamp is the time of the block's first sample.

**Not known**: Some report that Measurement is much quieter. The studio ignores sounds below −45 dBFS, the problem of R19. If a normal voice does not move the picture on a real device, the mode becomes Default.

## R31. Packages and signing

**Decision**: Mac: a `.dmg` with the app for both processors, signed for this computer only unless the owner has a Developer ID. No sandbox, but the hardened runtime. iPhone: an `.ipa`, signed with the owner's identity. Neither goes to a store.

**Rationale**: Without a sandbox the app writes into the person's folders as on Windows, and saved visualizations do not depend on who signed. Notarization needs a paid membership; without it the person allows the app once in System Settings.

An iPhone runs only signed apps. With a free Apple ID the profile [ends after 7 days](https://developer.apple.com/support/compare-memberships/), with a paid membership after about a year.

In 2010 the Free Software Foundation said that the terms of Apple's store do not go with the GPL ([report](https://lwn.net/Articles/391423/)). Whether it still sees it that way was not checked. For a store, the build without FFTW is the safe one. This is a summary, not legal advice.

## R32. Checking the Apple apps

**Decision**: In a build with the check mode, the app itself opens a port on this computer (`BH_PORT`). It runs JavaScript in the page with `CallAsyncJavaScript` and answers with the result. `app/checks/webkit.mjs` offers the same calls as `devtools.mjs` on top of it, so the steps of `studio.mjs` and `video.mjs` stay the same.

**Rationale**: WebKit has no DevTools port, and Safari's own protocol is not documented. The simulator shares the Mac's network and files, so one way serves both apps.

**To be shown on the first start** (task T124), because everything else rests on it: the page loads from `app://` with its policy, its workers start, WebGL 2 is there, FFTW is found inside the app, a script gets its answer through the port, and 86 spectra a second arrive.

## R33. The downloads: a folder on the website's server, with a list in it

*(Added on 2026-12-31 for User Story 8. The first version was a release on GitHub with a list built into the website. The user chose their own server the same day.)*

**Decision**: The owner copies the packages by hand into `/var/www/brain-harness/downloads/`, and after them `downloads.json`, the list of them. nginx sends both at `/downloads/`. The section asks for the list when it opens. `app/release.mjs` makes the list and prints the commands for copying. The whole section is one swapped module (R15), so the apps do not contain it.

**Rationale**: The folder is beside `web-client/` and `server/`. In the first, `rsync --delete` would remove the packages with the next deploy; the second is exchanged as a whole. The packages have 20 to 122 MB each, and the instance had 20 GB free on 2026-12-31.

nginx sends the files itself, because a slow download of 120 MB through the C# server would occupy a connection of it for minutes. It answers with the right types, lets an interrupted download go on (`Range`), and tells browsers to ask again each time (`no-cache`, with an `ETag`), so that a new list is seen at once. Tried with nginx 1.24, the site file of `deploy/` and 120 MB.

With the list on the server, a new package needs no deploy of the website. In return the page depends on a file that somebody can change by hand: entries that are not complete, or whose name is not one of ours, are left out, and an address is always the folder plus such a name.

What is published is read from the live website. When it cannot be read, `app/release.mjs` stops: with an empty list in its place, the other systems would vanish from the website.

**Alternatives considered**: A release on GitHub: no traffic for the instance, but the user wants to copy the files themselves. A list that the server makes from the folder: it would have to compute the SHA-256 of what is there, and so would confirm a damaged file too. `PUBLISH_PACKAGES` of the former App workflow: its files ended after 90 days and had FFTW inside. A `.tar.gz` for Windows: the ZIP exists, and Windows 10's Explorer cannot open the other. The `.ipa`: it runs only on devices that its profile names.

## Code that was tested

These calls compiled and ran with the versions above. Names are exact.

**FFTW** (`fftw3f`; flag 64 is `FFTW_ESTIMATE`):

```csharp
[DllImport("fftw3f")] static extern void* fftwf_malloc(nuint bytes);
[DllImport("fftw3f")] static extern nint fftwf_plan_dft_r2c_1d(int n, float* input, float* output, uint flags);
[DllImport("fftw3f")] static extern void fftwf_execute(nint plan);
// window[i] = 0.5f * (1.0f - MathF.Cos((float)(2.0 * Math.PI * i / (n - 1))))
// output holds n / 2 + 1 pairs (re, im); magnitude = MathF.Sqrt(re * re + im * im)
```

**Claude** (`using Anthropic; using Anthropic.Models.Beta.Messages; using Anthropic.Exceptions;`):

```csharp
var client = new AnthropicClient { ApiKey = key, HttpClient = http, MaxRetries = 1, Timeout = TimeSpan.FromSeconds(50) };
var p = MessageCreateParams.FromRawUnchecked(
    new Dictionary<string, JsonElement> { ["anthropic-beta"] = JsonSerializer.SerializeToElement("server-side-fallback-2026-07-01") },
    new Dictionary<string, JsonElement>(),
    body);                                  // Dictionary<string, JsonElement>: model, max_tokens, output_config, fallbacks, system, tools, messages
var m = await client.Beta.Messages.Create(p);
m.StopReason?.Raw(); m.RawData["content"]; m.RawData.TryGetValue("stop_details", out var details);
// AnthropicRateLimitException, AnthropicUnauthorizedException, AnthropicApiException (base), AnthropicIOException,
// TaskCanceledException on a timeout, System.Text.Json.JsonException when the answer is not JSON
```

**MCP** (`using ModelContextProtocol.Server; using ModelContextProtocol.Protocol; using ModelContextProtocol.Client;`):

```csharp
services.AddMcpServer(o => o.ServerInfo = new Implementation { Name = "brain-harness", Version = "1.0.0" })
    .WithHttpTransport(o => o.Stateless = true)
    .WithToolsFromAssembly().WithPromptsFromAssembly().WithResourcesFromAssembly()
    .WithRequestFilters(f => f.AddCallToolFilter(next => async (c, ct) =>
    {
        var schema = (c.MatchedPrimitive as McpServerTool)?.ProtocolTool.InputSchema;   // and c.Params?.Arguments
        return wrong ? new CallToolResult { IsError = true, Content = [new TextContentBlock { Text = text }] } : await next(c, ct);
    }));
app.MapMcp("/mcp");
app.MapMethods("/mcp", ["GET", "DELETE"], () => Results.Json(body, statusCode: 405));

[McpServerToolType] public static class AddTool
{
    [McpServerTool(Name = "add", Title = "Add numbers"), Description("Add two numbers together and return the sum.")]
    public static string Run([Description("First number")] double a, [Description("Second number")] double b) => …;
}
// [MinLength(1)], [AllowedValues("bullets", "paragraph", "one-line")] and a default value all reach the schema.
// [McpServerPromptType]/[McpServerPrompt(Name, Title)] returns a PromptMessage.
// [McpServerResourceType]/[McpServerResource(UriTemplate = "info://server", Name = "server-info", Title, MimeType)] returns a string.

// In memory, for the playground:
Pipe toServer = new(), toClient = new();
await using var server = McpServer.Create(new StreamServerTransport(toServer.Reader.AsStream(), toClient.Writer.AsStream(), "playground"),
    services.GetRequiredService<IOptions<McpServerOptions>>().Value, null, services);
_ = server.RunAsync();
await using var client = await McpClient.CreateAsync(new StreamClientTransport(toServer.Writer.AsStream(), toClient.Reader.AsStream()),
    new McpClientOptions { ClientInfo = new() { Name = "brain-harness-playground", Version = "1.0.0" } });
// ListToolsAsync, ListPromptsAsync, CallToolAsync(new CallToolRequestParams { Name, Arguments }), GetPromptAsync
```

An unknown tool throws `McpProtocolException`. `IsError` is null on success. An exception inside a tool reaches the caller only when it is an `McpException`.

**WebSocket**: `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.Zero })`, `await context.WebSockets.AcceptWebSocketAsync()`, `await socket.CloseOutputAsync((WebSocketCloseStatus)1013, "too many connections", ct)`. A client that vanishes shows up as `WebSocketException` with `ConnectionClosedPrematurely`.

**Settings with comments**: `new JsonSerializerOptions { ReadCommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true, PropertyNameCaseInsensitive = true }`.

**Swapping modules in Vite 8** (a plugin with `enforce: "pre"`; `pairs` maps full paths, written with `/` and without `?…`):

```js
async resolveId(source, importer, options) {
  const found = await this.resolve(source, importer, { ...options, skipSelf: true });
  return pairs.get(found?.id.split("?")[0].replace(/\\/g, "/")) ?? found;
}
// transformIndexHtml, order "pre": remove the Google tag, replace /src/main.jsx by /src/app/main.jsx
// transformIndexHtml, order "post": return [policy tag, MAUI's script tag], both with injectTo: "head-prepend"
```

**A tool example that is really compiled**: `<Compile Include="../../server/Mcp/Tools/EchoTool.cs.example" Link="EchoTool.cs" />` in the test project.

**Windows microphone** (`using NAudio.Wave;`):

```csharp
var recorder = await new WasapiRecorderBuilder().WithDefaultDeviceStreamRouting().WithSharedMode().WithEventSync().WithRawMode().BuildAsync(); // not Build(): following the default device needs BuildAsync
recorder.DataAvailable += (ReadOnlySpan<byte> buffer, AudioClientBufferFlags flags, long devicePosition, long qpcPosition) => …;
recorder.RecordingStopped += (sender, e) => …;          // e.Exception says why
recorder.WaveFormat;                                    // SampleRate, Channels, BitsPerSample, Encoding
recorder.StartRecording(); recorder.StopRecording();
new MMDeviceEnumerator().HasDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia);
```

Only the names were checked. The microphone itself was not opened.
