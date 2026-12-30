---
description: "Tasks for the C# server, and the Windows and Android apps"
---

# Tasks: C# server, and Windows and Android apps

**Input**: Design documents from `specs/008-csharp-maui/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Included. The 79 server tests have to move with the server, and the C# server is checked against recorded answers of the Node server (research R2).

**Organization**: Phases 1 to 3 replace the server. Phases 4 and 5 make the Windows app. Phases 6 to 9 add Android, video, packages and the last checks. Each of these three parts is one pull request.

**Status**: All phases are done, except the tasks for the user: T049 and T050 (Story 1), T078 (Story 2), T087 (Story 3), T093 (Story 4), T100 and T101 (Story 5), and T103, which waits for their answer. The workflow of T098 has not run yet: that needs a push. **(user)** marks the tasks that need the user: an install on their computer, a deploy, a real device, the signing key or a decision.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run at the same time as its neighbours (different files, no dependency on an unfinished task beside it)
- **[Story]**: the user story in spec.md

**Paths**: `WEB` = `web-client/src`, `WTESTS` = `web-client/src/__tests__`, `RECORDED` = `tests/Server.Tests/Recorded`. A contract is named by its file alone: `server-fft.md` means `specs/008-csharp-maui/contracts/server-fft.md`.

**For every task**: names, versions, texts and settings are in the contracts and are used as written. Calls that were already tried are at the end of [research.md](./research.md). C# tests: `dotnet test --solution BrainHarness.slnx`. Web client tests: `npm test` in `web-client/`. `server/.env` holds a secret: never print or copy it.

---

## Phase 1: Setup

- [X] T001 **(user)** Install the .NET SDK that `global.json` names (11.0.101, Windows x64, Microsoft's installer, administrator rights) after the user says yes. The SDKs already there stay. Check: in the repository, `dotnet --version` prints `11.0.101`.
- [X] T002 [P] Create `global.json`, `Directory.Build.props`, `Directory.Packages.props` (`ManagePackageVersionsCentrally` on) and `BrainHarness.slnx` as in `build-and-packages.md` § Projects, with the package versions of `plan.md`. The solution starts as `<Solution></Solution>`. Each later task that creates a project adds its `<Project Path="…" />` line by hand, except `app/Maui`.
- [X] T003 [P] In `.gitignore`, first end the last line (it has no line break), then add `bin/`, `obj/`, `TestResults/`, `*.user`, `web-client/dist-app/`, `native/fftw/src/`, `native/fftw/build/`, `native/fftw/out/`, `app/packages/`, `*.keystore` and `*.jks`. Create `.gitattributes` with `*.sh text eol=lf` (the scripts run on Linux) and `*.f32 binary`. Check: `git ls-files -ci --exclude-standard` prints nothing.
- [X] T004 [P] Write `native/fftw/build.ps1` as in `build-and-packages.md` § FFTW, points 1 to 4. FFTW's `CMakeLists.txt` asks for CMake 3.0, which CMake 4 refuses, so also pass `-DCMAKE_POLICY_VERSION_MINIMUM=3.5`. Build the three targets. Check that `fftwf_malloc`, `fftwf_free`, `fftwf_plan_dft_r2c_1d`, `fftwf_execute`, `fftwf_destroy_plan` and `fftwf_version` are exported, and that every Android `LOAD` segment has `0x4000`.
- [X] T005 Write `native/fftw/Fftw.targets` as in § FFTW, points 5 and 6: the property `UseFftw` (default `true`) with the constant `USE_FFTW`; `fftw3f.dll` copied beside Windows programs, also when publishing; `AndroidNativeLibrary` items for Android; nothing on Linux. A missing file stops the build with the exact command to run.
- [X] T006 [P] Create `server/media.config.jsonc` with exactly the text in `sound-library.md`. `server/media.config.js` stays until T044; until then a change goes into both files.

---

## Phase 2: Foundational (blocks every story)

**Purpose**: Record what the Node server answers before anything is replaced, and write the sound library that the server and the apps share.

### Record the Node server

- [X] T007 [P] Create the stand-in website `tests/Server.Tests/Site/`: `index.html` (title, `<div id="root">`, `<script type="module" src="/assets/app-12345678.js">`), `boot-assets.json` (`[{"url","size"}]`, one address containing `<`), `og/studio/julia.html` (another title), `assets/app-12345678.js`, `.css` and `.svg`, `logo.png` (1 × 1) and `robots.txt`.
- [X] T008 Write `server/test/manual/record.mjs` (Node 22, no network, no key). It runs the real server code with `buildApp` and `app.inject`, uses T007 as the website, scripts Claude with `server/test/helpers/fakeAnthropic.js`, fixes the clock at 2026-12-29T17:17:20Z with `mock.timers.enable({ apis: ["Date"], now })` from `node:test`, and writes the files of `data-model.md` § 7 to `RECORDED/`. The cases:

  | File | Cases |
  |---|---|
  | `http.json`: API | `/health` with GET, HEAD, POST, and `/health/`; `/mcp` with GET, DELETE, PUT; `/fft` without upgrade; `/api/nope`; GET `/api/chat`; `/api/capabilities` |
  | `http.json`: chat errors | Broken JSON, no body, empty JSON body, plain text, XML, an array, no prompt, empty prompt, a number as prompt, a text as history, a number inside history, over 1 MiB, 20 exchanges, no key |
  | `http.json`: tools and prompts | `add` with 2 + 3, 0.1 + 0.2, 1e21 + 1, a wrong type, a missing argument, no body, `arguments` as text; `get_time` by default, for Asia/Dubai and for a wrong zone; `summarize_text` with a wrong style and without a key; `ask_claude` with an empty question; `summarize` without a key and without its text; an unknown tool and prompt |
  | `http.json`: website | `/`, `/studio`, `/studio/`, `/studio/julia` with and without a query, `/playground`, `/apix`, `/studio//x`, `/studio/a.b`, HEAD and POST `/studio`; `/boot/index.js`, `/logo.png` with and without a range, `/index.html`, `/boot-assets.json`, `/robots.txt`, the three asset files, a missing asset; `/../package.json`, `/%2e%2e/package.json`, `/assets/..%2f..%2fpackage.json` |
  | `http.json`: other origins | With `cors`: a preflight, a GET from the allowed origin and from another one |
  | `chat.json` | The nine cases of `server/test/chat.test.js`; an unknown block and a signature in an answer; `pause_turn`; wrong arguments; API errors 400, 401, 429, 529, a timeout, a lost connection; a refusal with and without a category; the prompt `summarize` and both Claude tools with an answer, an error and a refusal |
  | `mcp.json` | `initialize`; the lists of tools, prompts and resources; `info://server`; `add` right and wrong; `get_time`; an unknown tool; `summarize` with and without its text; an unknown method; broken JSON; a wrong `Accept` |
  | `zones.json` | Every zone of `Intl.supportedValuesOf("timeZone")` and the old names (`US/Pacific`, `GMT`, `Zulu`, `Etc/GMT+5` and so on) at 2026-01-15T12:00:00Z, 2026-03-29T01:30:00Z, 2026-07-15T00:05:09Z and 2026-12-29T17:17:20Z |
  | `numbers.json` | -0, 0.1 + 0.2, 1e21, 1e-7, 123456789012345680000, 5e-324, the largest number, 1/3, and 200 pairs from a fixed random seed |
  | `fft-512.f32` | `fft 512 256` on `paritySignal()` |

- [X] T009 Compile `fft.c` (`npm run build:fft` in `server/`, on Linux or WSL), run T008 and keep `RECORDED/*` in the repository. Compare the result with every table in `specs/008-csharp-maui/contracts/server-http.md`, and correct the contract where it is wrong. Make sure that no key, no person's name and no path of a computer is in the files.
- [X] T010 [P] Write `web-client/scripts/makeResamplerFixture.js`. It sends `paritySignal()` through `createResampler` from 48,000 and from 44,100 to 22,050 Hz in blocks of 1, 7, 128 and 1,000 samples, and writes `tests/Audio.Tests/Recorded/resampler-48000.f32`, `resampler-44100.f32` and `resampler.json` (sizes, SHA-256). Add `WTESTS/studio/audio/resamplerFixture.test.js`, which compares today's resampler with these files, so nobody changes one side alone.

### The sound library (`sound-library.md`)

- [X] T011 Create `audio/BrainHarness.Audio.csproj` (`net11.0`, `AllowUnsafeBlocks`, `IsAotCompatible`, so trimming problems show up as warnings) and `tests/Audio.Tests/Audio.Tests.csproj` (`OutputType` Exe, only `xunit.v3`, links `tests/Shared/*.cs`, imports `Fftw.targets`). In `tests/Shared/`: `Repository.cs` (finds the repository upwards from the working folder, then from the program's folder), `Native.cs` (skips a test when FFTW or ffmpeg is missing, fails it when `REQUIRE_NATIVE=1`), `Tone.cs` (a sine; the highest index of a spectrum) and `TestSignal.cs` (a port of `WEB/studio/audio/analysis/testSignal.js`). First test: the signal's SHA-256 is the one in `RECORDED/fft-512.json`.
- [X] T012 [P] Write the tests first: `tests/Audio.Tests/AnalyzerTests.cs` and `SpectrumFramerTests.cs`. Every row of § Agreed numbers for both analyzers; `n` samples give `floor(n / hop)` spectra; blocks of 1, 3, 7, 4,096 and random sizes give identical spectra; `Restart` keeps counting; no memory is allocated after the first call; wrong lengths throw; eight threads make, use and free 100 analyzers each.
- [X] T013 Write `audio/ISpectrumAnalyzer.cs`, `audio/Hann.cs`, `audio/ManagedAnalyzer.cs` and `audio/SpectrumFramer.cs`.
- [X] T014 Write `audio/FftwNative.cs`, `audio/FftwAnalyzer.cs` and `audio/Analyzers.cs`. A `NativeLibrary` resolver looks for `fftw3f.dll`, `libfftw3f.so.3` or `libfftw3f.so`. `fftwf_version` is a text in the library, read with `NativeLibrary.GetExport`. With `UseFftw=false` the two FFTW files are not compiled.
- [X] T015 [P] Write `audio/MediaSettings.cs` with `tests/Audio.Tests/MediaSettingsTests.cs`: the file of T006 gives the defaults of `data-model.md` § 1; each rule has a test with its exact error text; an unknown setting is an error that names it.
- [X] T016 [P] Write `audio/StreamingResampler.cs`, a port of `WEB/studio/audio/resampler.js`, with `tests/Audio.Tests/StreamingResamplerTests.cs`: both recordings of T010 within 1e-6 for every block size, equal rates pass through, `Reset` starts again.
- [X] T017 [P] Write `audio/MonoConverter.cs` with `tests/Audio.Tests/MonoConverterTests.cs`: each format with 1, 2 and 4 channels, the largest and smallest values, an incomplete last frame.
- [X] T018 Run `tests/Audio.Tests` with `REQUIRE_NATIVE=1` on Windows and on Linux, and once with `-p:UseFftw=false`. Without an SDK on Linux: `dotnet publish tests/Audio.Tests -r linux-x64 --self-contained`, then start the program there (it needs `libfftw3-single3`). Write the largest differences and the times into a new `specs/008-csharp-maui/measurements.md` (SC-002).

**Checkpoint**: the recording is complete, and C# gives the numbers of `fft.c` on both systems. The website is untouched.

---

## Phase 3: User Story 1 - The same website on a C# server (Priority: P1) 🎯 MVP

**Goal**: a C# server gives the same answers, runs FFTW itself, and replaces the Node server.

**Independent test**: the replays pass, and the website works on the C# server, with the microphone too ([quickstart.md](./quickstart.md) § Story 1).

### Start

- [X] T019 [US1] Create `server/BrainHarness.Server.csproj` (`build-and-packages.md` § Projects, point 4; references `audio/`, imports `Fftw.targets`), `server/Program.cs`, `server/ServerApp.cs` with only `/health`, `server/Claude/IClaudeClient.cs` (one method: the request as JSON in, `ClaudeReply` with stop reason, content and stop details out), `server/Fft/IAudioDecoder.cs` (bytes in, samples out), and `tests/Server.Tests/Server.Tests.csproj` with `Helpers/TestServer.cs`. The helper starts the real `ServerApp` on a free port with given `ServerOptions`, `IClaudeClient`, `TimeProvider`, analyzer factory and decoder.

### Tests (write first; they must fail)

- [X] T020 [P] [US1] `tests/Server.Tests/HttpReplayTests.cs`, `McpReplayTests.cs` and `Helpers/Recording.cs`: one test for each recorded entry. JSON is compared as JSON (order of fields and `$schema` ignored), other texts with unified line ends, files by bytes. `AcceptedDifferences.cs` lists, by entry, the exact answer expected instead and its row in `server-http.md` § Accepted differences. An entry that is no longer needed fails.
- [X] T021 [P] [US1] `tests/Server.Tests/ChatReplayTests.cs` with `Helpers/FakeClaude.cs`: the answers, and everything that was sent to Claude, as in `RECORDED/chat.json`. `ClaudeClientTests.cs`: the real client with a stand-in `HttpMessageHandler`: beta header, `fallbacks`, unknown blocks unchanged, one retry, 50 seconds, each error of `server-http.md` § Errors.
- [X] T022 [P] [US1] `tests/Server.Tests/JsTextTests.cs`: every line of `RECORDED/zones.json` and `RECORDED/numbers.json`, and the invalid zones of `server-http.md` § Times as text.
- [X] T023 [P] [US1] `tests/Server.Tests/ServerOptionsTests.cs` (order of the sources, defaults, error texts, server folder; quotes and comments in `.env`) and `SelfCheckTests.cs` (the output of `server-http.md` § `--check`, exit code 0 and 1, the key never appears).
- [X] T024 [P] [US1] `tests/Server.Tests/SiteTests.cs`: what the recording cannot show. Without a built website the API still works; a broken `boot-assets.json` still gives a page; a changed `index.html` is used without a restart; `server/public/` wins over `WEB_ROOT`; raw requests with `..` never leave the two folders.
- [X] T025 [P] [US1] `tests/Server.Tests/FftProtocolTests.cs` with `Helpers/FftClient.cs`: every numbered rule of `server-fft.md` and every close code. Port the cases of `server/test/fft.protocol.test.js`, `fftSession.unit.test.js` and the origin cases of `audio.units.test.js`. New: an analyzer that throws gives 1011 and the server carries on; an abrupt disconnect frees the place; stopping the server gives 1001 to all within 5 seconds.
- [X] T026 [P] [US1] `tests/Server.Tests/FftLiveTests.cs` with the real FFTW: a 1 kHz tone in real time (highest value at index 23, no spectrum lost), WebM/Opus through ffmpeg, no ffmpeg process one second after the client vanishes, ten tones at once, the 17th refused, memory at ten times real time. The full minute of SC-003 runs with `LONG_TESTS=1`.

### Implementation

- [X] T027 [P] [US1] Write `server/DotEnv.cs` (reads the lines as Node's `--env-file` does, never changes the environment) and `server/ServerOptions.cs` (`data-model.md` § 2).
- [X] T028 [P] [US1] Write `server/Errors.cs`: `ApiException(status, code, message)`, the JSON of every error in `server-http.md` § Errors, the 404 text, a log entry from status 500 on. A visitor who leaves early is not an error.
- [X] T029 [P] [US1] Write `server/Site/SiteEndpoints.cs` and `PageBuilder.cs` (`server-http.md` § Pages), with the style and markup of `server/src/site/page.js` as embedded files `server/Site/loader.css` and `loader.html`. Read the page and `boot-assets.json` for every request, as today: the website is deployed on its own, without a restart.
- [X] T030 [P] [US1] Write `server/Mcp/JsNumber.cs` and `server/Mcp/JsTime.cs` (`server-http.md` § Numbers and § Times as text). The table of short names holds the zones for which `zones.json` has one.
- [X] T031 [P] [US1] Write `server/Claude/ClaudeClient.cs` (research R8; without a key every call throws 503 `missing_api_key`) and `server/Claude/ClaudeText.cs`, the port of `callClaude` in `server/src/anthropic.js`, used by the two Claude tools and the prompt.
- [X] T032 [US1] Write `server/Mcp/McpSetup.cs` (without sessions; 405 for GET and DELETE), `ArgumentCheck.cs` (the texts of `server-http.md` § Tools, point 3), `Tools/AddTool.cs`, `Tools/GetTimeTool.cs`, `Prompts/SummarizePrompt.cs` and `Resources/ServerInfoResource.cs`, as ports of `server/src/mcp/`.
- [X] T033 [US1] Write `server/Mcp/Tools/SummarizeTextTool.cs`, `server/Mcp/Tools/AskClaudeTool.cs` and `server/Mcp/Tools/EchoTool.cs.example`. `tests/Server.Tests` compiles the example as linked code and calls it, which proves FR-008: one new file is enough.
- [X] T034 [US1] Write `server/Mcp/PlaygroundMcp.cs` (the in-memory client of research, "Code that was tested") and `server/Chat/ChatRunner.cs` (`server-http.md` § Chat), a port of `server/src/chat/runChat.js`.
- [X] T035 [US1] Write `server/Api/ApiEndpoints.cs` and `server/Api/RequestChecks.cs`: chat, capabilities, tools and prompts, with the checks in the order of `server-http.md` § Errors.
- [X] T036 [P] [US1] Write `server/Fft/FftMessages.cs` (config and drop messages) and `server/Fft/SendQueue.cs`: spectra above `maxBufferedBytes` are skipped and counted, the notice comes just before the next one sent, a close request goes through the same queue. Test the queue alone in `tests/Server.Tests/SendQueueTests.cs`.
- [X] T037 [US1] Write `server/Fft/FftEndpoint.cs` (opening checks, the count) and `server/Fft/FftSession.cs` (receiving loop, sending loop, idle timer, ending) after `server-fft.md`. Never cancel a pending receive to end a connection (rule 11).
- [X] T038 [US1] Write `server/Fft/FfmpegDecoder.cs` for `format=encoded` (`server-fft.md`, rules 7, 9 and 14). It implements `IAudioDecoder` of T019.
- [X] T039 [US1] Write `server/SelfCheck.cs` and call it from `server/Program.cs` for `--check`.
- [X] T040 [US1] Complete `server/ServerApp.cs` in the order of `server-http.md` § Addresses, with CORS, without a `Server` header, and with one line for each log entry (nginx already logs the requests). Run all C# tests on Windows and Linux until every replay passes. Where ffmpeg is not installed, its tests are skipped; they run on GitHub in T043's pull request job. Write the numbers of SC-001 and SC-003 into `specs/008-csharp-maui/measurements.md`.

### Deploy

- [X] T041 [P] [US1] Write `deploy/swap.sh` as in `build-and-packages.md` § Server deploy, point 6, with `--back`. Write `deploy/swap.test.sh`, which runs it in a temporary folder with stand-ins for `sudo`, `systemctl`, `apt-get` and `curl`: a healthy switch; a failed check or trial changes nothing; an unhealthy start puts folder and unit back and ends with 1; `--back` works; a second deploy replaces `server.prev`; a first deploy on a new instance has no old version.
- [X] T042 [P] [US1] Change `deploy/brain-harness.service` (§ Server deploy, point 8), `deploy/setup-ec2.sh` (installs `nginx rsync ffmpeg libfftw3-single3`, makes the folder `deploy` instead of `fft`; no Node, no word about Deploy FFT) and the comments in `deploy/nginx-brain-harness.conf`.
- [X] T043 [US1] Rewrite `.github/workflows/deploy-server.yml` after § Server deploy, points 1 to 7, as two jobs: `test`, which also runs for pull requests and includes `deploy/swap.test.sh`, and `deploy`. Upload `swap.sh` and the unit to `/var/www/brain-harness/deploy/`, so going back by hand is possible. Keep the SSH step, the nginx step and the public health check. Values stay out of command lines and logs.

### The switch

- [X] T044 [US1] When every replay passes: delete `server/src/`, `server/test/`, `server/package.json`, `server/package-lock.json`, `server/media.config.js` and `.github/workflows/deploy-fft.yml`. First move `server/test/manual/makeFftFixture.js` to `web-client/scripts/makeFftFixture.js` and correct its paths. `fft.c` stays, as the reference of the recordings. In `server/BrainHarness.Server.csproj` keep only `node_modules/**` excluded: the folder may still be on a developer's disk. Tell the user that `server/node_modules` and the compiled `fft` on their computer are no longer used; deleting them is up to them.
- [X] T045 [P] [US1] Correct the comments that name deleted files: `fft.c` lines 7 and 8 (then its new SHA-256 in `WTESTS/fixtures/fftc-parity.json` and `RECORDED/fft-512.json`), `web-client/build/bootAssets.js`, `WEB/studio/audio/analysis/config.js`, `WTESTS/studio/audio/sizes.test.js`, `server/public/boot/README.md`, and whatever `git grep -nE "server/src|media\.config\.js\b|Fastify|build:fft|FFT_BIN"` still finds outside `specs/`.
- [X] T046 [P] [US1] Rewrite `README.md`, `docs/deploy.md`, `docs/adding-a-tool.md` and `server/.env.example` for the C# server: how to run and test it, `--check`, `media.config.jsonc`, the switch and going back. Say that the studio sends the microphone's sound to `/fft` (README and guide deny it today, FR-009).
- [X] T047 [P] [US1] Add a dated note at the top of `specs/001-brain-harness-test-ui/contracts/http-api.md` and of `fft-websocket.md`, `fft-program.md` and `feature-dataset.md` in `specs/006-sync-audio-visual/contracts/`: the server is C# now, and which contract of 008 holds.
- [X] T048 [US1] Check the whole: all C# tests; `npm test`, `npm run test:gpu` and `npm run build` in `web-client/`; then the built website on the C# server in a real Chromium with its built-in fake microphone (`--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`): loading screen, `/`, `/studio/julia`, `/playground`, and Audio-reactive dunes with 85 to 87 responses a second. Save the numbers in `specs/008-csharp-maui/measurements.md`.
- [ ] T049 [US1] **(user)** Try it with a real microphone and the key: `specs/008-csharp-maui/quickstart.md` § Story 1, steps 1 to 3.
- [ ] T050 [US1] **(user)** After a yes from the user, push the branch and run the workflow `.github/workflows/deploy-server.yml` by hand from the branch. First read what it says about the instance (CPU type, memory, disk). Measure how long the website is away (SC-004), then test `swap.sh --back` and forward again (quickstart § Story 1, steps 4 and 5).

**Checkpoint**: first pull request. The website runs on C#, and no FFT program is started any more.

---

## Phase 4: Foundational for the apps (blocks Stories 2 to 5)

**Purpose**: the studio gets an app version without changing the website, and the app's logic exists and is tested before there is a window.

- [X] T051 **(user)** After a yes from the user, install what `app/Maui` needs: `dotnet workload install maui-windows maui-android` (administrator rights), and, when the project exists (T069), the Android platform and its licences with `dotnet build app/Maui -f net11.0-android -t:InstallAndroidDependencies` and the paths of the Android SDK and a JDK 21.

### Room for a second version in the studio (the website stays as it is)

- [X] T052 Create `WEB/studio/core/host.js` with the website's behaviour (`app-web-build.md` § host.js) and use it in `core/exportFile.js` (`downloadBlob`, `downloadPng` and `exportSaved` return the result), `core/shareLink.js`, `components/ShareMenu.jsx`, `components/MyVisualizations.jsx`, `audio/audioController.js` (message through `ctx.reportNotice`) and `components/Viewer.jsx` (`keepAwake(playing)`, and `false` on leaving). When a result has a `message` (`result?.message`, because stand-ins in tests return nothing), show it where the component shows its messages. Test in `WTESTS/studio/core/host.test.js`: same download, same texts, nothing shown that was not shown before.
- [X] T053 Create `WEB/studio/core/wording.js` with today's texts (`app-web-build.md` § wording.js, without `LICENCES`, which comes with T095) and use it in the files that hold them now: `catalog.js`, `StudioPage.jsx`, `audio/audioController.js`, `audio/messages.js`, `components/` (`MyVisualizations`, `SaveDialog`, `ShareMenu`, `Viewer`), `core/storage.js`, `core/videoRecorder.js`, and `visualizations/` (`fluid`, `audioFluid`, `audioDunes`, both `kaleidoscope` files, `random`). Test in `WTESTS/studio/core/wording.test.js`: every text letter by letter.
- [X] T054 Show that the website did not change: `npm test` and `npm run test:gpu` in `web-client/` pass without editing an existing test, and the texts and addresses in `web-client/dist/` are the same as before T052.

### The studio's app version (`app-web-build.md`, `app-bridge.md`)

- [X] T055 [P] Write `app/bridge-examples.json`: one example of every message in `app-bridge.md`, both directions, with two spectra in `mic.spectra`.
- [X] T056 [P] Write `web-client/build/appBuild.js` (swaps the five modules by their resolved path; changes the page as in § The page), `web-client/vite.app.config.js`, `web-client/build/checkAppBuild.js` (§ Checks on the finished build) and the script `build:app` in `web-client/package.json`. Test the plugin and the check in `WTESTS/app/appBuild.test.js`.
- [X] T057 Write `WEB/app/bridge.js` (`startBridge`, `send`, `request`, `on`, `platform`, `version`), `WEB/app/main.jsx` (§ The page, point 4) and `WEB/app/NoPlayground.jsx`. Test in `WTESTS/app/bridge.test.js` with `app/bridge-examples.json`: ids, exactly one `done`, unknown messages, no `hello`.
- [X] T058 [P] Write `WEB/app/host.js` and `WEB/app/wording.js`. Test in `WTESTS/app/host.test.js`: pieces of 786,432 bytes, waiting for `file.next`, progress, cancel, every error as a sentence, links to `https://visualization-playground.space`; and the two systems' microphone texts.
- [X] T059 [P] Write `WEB/app/fullscreen.js`, `WEB/app/app.css` and `WEB/app/back.js` (order: full screen, the last open dialog through its `cancel` event, the settings panel through Escape). Test in `WTESTS/app/screen.test.jsx` with the real `Viewer`, `SaveDialog` and `SettingsSheet`.
- [X] T060 [P] Write `WEB/app/nativeSession.js` after `app-bridge.md` § Listening, point 6, with the same session object as `WEB/studio/audio/audioSession.js` (research R17: not with `syncClock.js`). Test in `WTESTS/app/nativeSession.test.js`: every state and code, `hidden` and `asked`, a gap, late spectra, latency, 86 a second, Try again, and the unchanged `audioController.js` on top of it.
- [X] T061 Write `WTESTS/app/swaps.test.js`: each pair of modules exports the same names, and each app file is really used in the build. Run `npm run build:app` in `web-client/` and correct what its check finds.

### The app's logic in C# (`app/Core`, no screen needed)

- [X] T062 [P] Create `app/Core/BrainHarness.App.Core.csproj` (`net11.0`, `IsAotCompatible`, which includes `IsTrimmable`, references `audio/`) and `tests/App.Tests/App.Tests.csproj`, both in `BrainHarness.slnx`.
- [X] T063 Write `app/Core/Bridge/Messages.cs` (one record for each message) and `app/Core/Bridge/BridgeJson.cs` (source-generated JSON, because Android is trimmed; unknown messages give null). Test in `tests/App.Tests/MessagesTests.cs`: every example of `app/bridge-examples.json` read and written.
- [X] T064 [P] Write `app/Core/Listening/IMicrophone.cs` (start with a listener that gets one channel of floats, the rate, and the time of the last sample; stop; failures by code), `ToneMicrophone.cs` (a tone, or given samples once, at real speed) and `SpectrumOutbox.cs` (at most 86 waiting, the oldest dropped, one hand-over at a time, `Base64Url`). Test in `tests/App.Tests/SpectrumOutboxTests.cs`.
- [X] T065 Write `app/Core/Listening/MicrophoneSession.cs`: microphone, `StreamingResampler`, `SpectrumFramer`, `SpectrumOutbox`; listening only when wanted **and** visible; the framer and the resampler start again after a pause while the numbers continue. Test in `tests/App.Tests/MicrophoneSessionTests.cs` with a stand-in microphone: every row of `data-model.md` § 5, quick start and stop in any order, a late callback after stop, FFTW missing gives `unreachable`.
- [X] T066 [P] Write `app/Core/Files/FileNames.cs` (last part only, forbidden characters and reserved Windows names, length, ` (2)`), `IFileSaver.cs`, `FolderFileSaver.cs` (temporary name, size check, free space, removal on failure) and `FileReceiver.cs` (`app-bridge.md` § Files). Test in `tests/App.Tests/FileTests.cs`: wrong order, wrong size, cancel, a full disk, two files at once, a name such as `..\..\x`.
- [X] T067 Write `app/Core/Bridge/IPage.cs` (sends text on the UI thread), `IDevice.cs` (clipboard, picker, full screen, awake, system, version) and `AppBridge.cs`, which handles every message. Nothing may throw out of it; every `id` gets one `done`; `ready` ends what an earlier page started; Back waits at most 500 ms. Test in `tests/App.Tests/AppBridgeTests.cs`, also with a device that throws at every call.

**Checkpoint**: the website is unchanged, `npm run build:app` gives a clean page, and the app's logic passes its tests without a window.

---

## Phase 5: User Story 2 - The Windows app, offline (Priority: P2)

**Goal**: the studio as a Windows program that records, converts and analyses the sound itself.

**Independent test**: `node app/checks/windows.mjs` passes without one request to the outside, and with the network off the user's voice moves the dunes.

- [X] T068 [P] [US2] Make `app/Maui/Resources/AppIcon/appicon.png` and `Resources/Splash/splash.png` (1,024 px): the studio's Julia set, drawn by the visualization itself in Chromium. `web-client/public/logo.png` is too small for this (192 px).
- [X] T069 [US2] Create `app/Maui/BrainHarness.App.csproj` from `dotnet new maui-blank`, without the iOS, Mac and Tizen parts: name, id and systems as in `build-and-packages.md` § App; `WindowsPackageType` None; `Microsoft.Maui.Controls` 11.0.20, and `NAudio.Wasapi` 3.4.0 only for Windows; `MauiAsset` items for `web-client/dist-app/**` as `wwwroot/…` and for `server/media.config.jsonc`; `Fftw.targets`; a clear error when `dist-app` is missing. Add `MauiProgram.cs` and `App.cs`.
- [X] T070 [US2] Write `app/Maui/StudioPage.cs`: a `HybridWebView` (`HybridRoot` `wwwroot`) that fills the page and passes messages between `RawMessageReceived`, `AppBridge` and `SendRawMessage`. The system window's `VisibilityChanged` tells the session whether it is visible, connected once the window's handler exists. Developer tools only in Debug.
- [X] T071 [US2] Write `app/Maui/PageRequests.cs` for `WebResourceRequested`: page paths get `index.html`; every address outside `https://0.0.0.1/` is refused, also for new windows and navigation (research R22).
- [X] T072 [P] [US2] Write `app/Maui/Platforms/Windows/WasapiMicrophone.cs` with NAudio (research R18 and "Code that was tested"): raw mode where the device has it, `MonoConverter`, capture time from `qpcPosition`, silent blocks as zeros. Codes: 0x80070005 → `mic-denied`, no device → `mic-missing`, 0x8889000A → `busy`, stopped with an error → `lost`. NAudio's events never run into a stopped session.
- [X] T073 [P] [US2] Write `app/Maui/MauiDevice.cs` (clipboard, file picker for `.json` with the 2 MB limit, screen awake, version; all on the UI thread) and `app/Maui/Platforms/Windows/WindowsFolders.cs` (Pictures, Videos and Downloads from the system's known folders, with `FolderFileSaver`).
- [X] T074 [US2] Write `app/Maui/Platforms/Windows/WindowsScreen.cs`: full screen with `AppWindow.SetPresenter`, nothing of MAUI's title bar left, `screen` sent also when Windows ends it. Put the web view's data where `build-and-packages.md` § App says. Without the WebView2 Runtime, show a page that says what to install.
- [X] T075 [US2] Write `app/Maui/CheckMode.cs`, compiled only in Debug: `BH_TONE` and `BH_FILES` as in `build-and-packages.md` § App. For `BH_TONE=signal` the Debug build links `tests/Shared/TestSignal.cs`. A test in `tests/App.Tests/ReleaseTests.cs` makes sure that the names are not in a Release build.
- [X] T076 [US2] Write `app/checks/devtools.mjs` (a small DevTools client on Node's own `WebSocket`), `app/checks/studio.mjs` (the steps for both systems) and `app/checks/windows.mjs` (starts the Debug app with a free port and a temporary folder, runs the steps, ends the app). Steps: 29 cards; each visualization opens without an error; tone: 85 to 87 spectra a second, highest value at the right index, latency below 100 ms; `BH_TONE=signal`: spectra equal `RECORDED/fft-512.f32`; picture, settings and data on disk; import; copied link; full screen on and off; no request to any other address. It stops only the app it started.
- [X] T077 [US2] Run `node app/checks/windows.mjs`, and once more with a build made with `-p:UseFftw=false`. Correct what fails. The network stays on here: the check proves that nothing is asked from outside, and T078 is done with the network off. Compare the speed of the fluid, the dunes, the kaleidoscope and the Mandelbrot set with Edge on the same computer. Write the numbers into `specs/008-csharp-maui/measurements.md` (SC-005, SC-006).
- [ ] T078 [US2] **(user)** Try the app with a real microphone and the network off: `specs/008-csharp-maui/quickstart.md` § Story 2, steps 1 to 5.

**Checkpoint**: second pull request. A complete Windows app, started from the development computer.

---

## Phase 6: User Story 3 - The Android app (Priority: P3)

**Goal**: the same app on a phone, with Android's permission, Back button, gallery and screen.

**Independent test**: `node app/checks/android.mjs` passes in the emulator in flight mode, and the user tries it on a phone.

- [X] T079 [US3] Add Android to `app/Maui/BrainHarness.App.csproj` (ARM64 only in Release, also x64 in Debug) and write `app/Maui/Platforms/Android/AndroidManifest.xml` (permissions as in `build-and-packages.md` § App; `INTERNET` only in Debug, for the debugger), `MainActivity.cs` (as in MAUI's template, with the fixed name `space.visualizationplayground.studio.MainActivity`) and `MainApplication.cs`.
- [X] T080 [P] [US3] Write `app/Maui/Platforms/Android/AudioRecordMicrophone.cs` (research R19): asks for the permission, opens `AudioRecord` with the rate from `media.config.jsonc`, reads floats on its own thread, takes the capture time from `GetTimestamp`. Refused → `mic-denied`, cannot be opened → `busy`, read error → `lost`. `Stop` returns only when the thread has ended.
- [X] T081 [P] [US3] Write `app/Maui/Platforms/Android/MediaStoreFileSaver.cs`: Android 10 and later through `MediaStore` with `IS_PENDING`, Android 7 to 9 into the public folder after the storage permission, then the media scanner (`data-model.md` § 6).
- [X] T082 [P] [US3] Write `app/Maui/Platforms/Android/AndroidScreen.cs`: full screen hides the system bars and uses the area around the camera hole; otherwise the page stays clear of both; `screen` is sent when Android brings the bars back. The screen stays on only while the app is visible.
- [X] T083 [US3] In `app/Maui/Platforms/Android/AndroidWebView.cs`, the Android part of `StudioPage`, override `OnBackButtonPressed` after `app-bridge.md` § Back: ask the page, then the web view's history, then `MoveTaskToBack(true)`.
- [X] T084 [US3] Write `app/checks/android.mjs`: installs the Debug app in the running emulator (or starts one, and stops only that one at the end), turns flight mode on, starts it with `am start -e BH_TONE 1000`, forwards the web view's debugging port, runs `studio.mjs`, then the Back button in a dialog, in the settings panel, in full screen, in a visualization and on the first page. It looks for the saved picture with `adb shell content query`.
- [X] T085 [US3] Write `app/checks/package.mjs`: reads a finished APK with `aapt2` and `llvm-readelf`: exactly the allowed permissions, ARM64 only, FFTW inside, 16 KB alignment, no `sk-ant-`, no names of the check mode.
- [X] T086 [US3] Run T084 and T085 in `app/checks/`. Then start the trimmed Release app in the emulator (built once for x64) and try every button, because trimming can break what works in Debug. Write the numbers into `specs/008-csharp-maui/measurements.md` (SC-002, SC-005, SC-006).
- [ ] T087 [US3] **(user)** Try it on a real phone in flight mode: `specs/008-csharp-maui/quickstart.md` § Story 3, steps 1 to 8.

**Checkpoint**: the studio works on a phone without a network.

---

## Phase 7: User Story 4 - Record a video in the app (Priority: P4)

**Goal**: a video of up to 60 seconds, made and saved on the device.

**Independent test**: 10 seconds and 60 seconds on both systems, played in the system's own player.

- [X] T088 [P] [US4] Write the tests first: in `WTESTS/app/host.test.js` the quick way through `window.AppFiles` and its errors, and a new `WTESTS/app/shareMenu.test.jsx`: "Saving… 40%" while a video is saved, then where it is; an error text; no saving after a cancel.
- [X] T089 [US4] In `WEB/studio/components/ShareMenu.jsx`, wait for the result of `saveFile` and show its progress and message. On the website the texts and their order stay as they are, because `message` is null there.
- [X] T090 [P] [US4] Write `app/Maui/Platforms/Android/AppFiles.java` and `AppFilesInterface.cs`: `piece(id, index, data)` hands the bytes to `FileReceiver` and returns `""` or an error, only for the page's own origin. The class is added as `AndroidJavaSource` with `Bind="true"` and attached in `WebViewInitialized`. This binding was not tried before: check it in a trimmed Release build first. *(It works there: 2026-12-30.)*
- [X] T091 [US4] Use `window.AppFiles` in `WEB/app/host.js` for files above one piece, and check the free space for the whole `size` at `file.start`, in `app/Core/Files/FileReceiver.cs` and `MediaStoreFileSaver.cs` (`no-space`).
- [X] T092 [US4] Write `app/checks/video.mjs` for both systems: record 10 seconds of the kaleidoscope; the file begins with an MP4 or WebM header and plays in Chromium with the right length and size; save a generated 60 MB file and compare its SHA-256; cancel in the middle and find no file. Write the times into `specs/008-csharp-maui/measurements.md`.
- [ ] T093 [US4] **(user)** Record on the computer and on the phone: `specs/008-csharp-maui/quickstart.md` § Story 4, steps 1 to 3 (SC-007).

**Checkpoint**: videos are made and saved on both systems.

---

## Phase 8: User Story 5 - Install the apps (Priority: P5)

**Goal**: one command, or GitHub, makes an installable package for each system.

**Independent test**: both packages start on devices without developer tools.

- [X] T094 [P] [US5] Write `app/licences.txt`: the texts for everything that is really in the two packages. Take the list from `dotnet list app/Maui package --include-transitive`, from the unpacked packages and from `web-client/package.json`. FFTW's GPL text and the address of its source come first.
- [X] T095 [P] [US5] Add `LICENCES` to `WEB/studio/core/wording.js` (`null`) and `WEB/app/wording.js`, and `WEB/studio/components/Licences.jsx`: a small link at the bottom of the studio that opens the text in a dialog, only in the app. Test in `WTESTS/app/licences.test.jsx`, and that the website shows nothing.
- [X] T096 [US5] Write `app/pack.ps1` as in `build-and-packages.md` § Packages. For Android the passwords go to the build as `env:ANDROID_KEYSTORE_PASSWORD`, never as text. It ends with `app/checks/package.mjs`, or for Windows a start from the unpacked zip in another folder.
- [X] T097 [P] [US5] Write `docs/app.md`: building and starting both apps, the check mode, making the key with `keytool` and where to keep it, `pack.ps1`, installing on Windows (the "unknown publisher" warning) and on a phone, updates and version numbers, and the decision about FFTW's licence with both ways out (research R4).
- [X] T098 [US5] Write `.github/workflows/app.yml` as in § App workflow. Uploading depends on the repository variable `PUBLISH_PACKAGES`. If GitHub's Windows machine cannot show the app's window, keep building and testing there, and say in the workflow that the check runs only on a computer.
- [X] T099 [US5] Build both packages with `-p:UseFftw=false` through `app/pack.ps1`, start them, and check that nothing of FFTW is inside. The numbers themselves were compared in T018 and T077.
- [ ] T100 [US5] **(user)** Make the signing key after `docs/app.md`, build both packages, install them on another Windows computer and on the phone, and update the phone's app once: `specs/008-csharp-maui/quickstart.md` § Story 5 (SC-008).
- [ ] T101 [US5] **(user)** Decide about FFTW's licence (research R4 in `specs/008-csharp-maui/research.md`): only own devices, the app's source under the GPL, a paid licence, or the build without FFTW. Until then `PUBLISH_PACKAGES` stays unset.

**Checkpoint**: both apps can be installed.

---

## Phase 9: Polish

- [X] T102 [P] Add the apps to `README.md` (what they are, folders, commands), and to `docs/adding-a-visualization.md` what a new visualization needs so that it also works in the app: texts through `wording.js`, no address from outside, a run of `npm run build:app`.
- [ ] T103 [P] Ask the user, then correct "23 generative and algorithmic visualizations in your browser" to 29 in `WEB/site.js`. It is in the website's link previews, so it changes the website (FR-001).
- [X] T104 Compare everything with SC-001 to SC-008 in `specs/008-csharp-maui/spec.md` and complete `specs/008-csharp-maui/measurements.md`. Report what is not reached, with its number.
- [X] T105 Look through all new files for what must not be in a public repository: keys, email addresses, paths of a computer, packages, FFTW's binaries. Remove code that is not used. Run `git status --ignored` and check that `.gitignore` covers what the builds leave behind.
- [X] T106 Run everything once more: `dotnet test --solution BrainHarness.slnx`, `npm run test:all`, `npm run build` and `npm run build:app` in `web-client/`, and the scripts in `app/checks/`. Report each failure with its output.

---

## Dependencies

- **Phase 1**: T001, T002 → everything in C#. T004 → T005. T003 and T006 at any time.
- **Phase 2**: T007 → T008 → T009. T011 needs T005 and T009. Then T012 → T013 → T014; T015 needs T006; T016 needs T010; T017 needs only T011; T018 comes last. The recording must be finished before T044 deletes the Node code.
- **Story 1**: T019 → tests T020 to T026 → T027 to T031 → T032 → T033 → T034 → T035; T036 → T037 → T038; T039 needs T027; all → T040. T041, T042 → T043. T040 and T043 → T044 → T045 to T047 → T048 → T049 → T050.
- **Phase 4** needs only Phase 2. T052 → T053 → T054. T055 → T057, T063. T057 → T058 to T060 → T061 (with T056). T062 → T063 to T066 → T067.
- **Story 2** needs Phase 4 and the workloads (T051). T068 → T069 → T070 → T071; T072 to T074 after T069; T075 → T076 → T077 → T078.
- **Story 3** needs T069 to T071, T075 and T076 of Story 2. T079 → T080 to T083 → T084, T085 → T086 → T087.
- **Story 4** needs Story 2 for Windows and Story 3 for Android. T088 → T089, T090 → T091 → T092 → T093.
- **Story 5** needs Story 2 for the Windows package, Story 3 for the Android package. T094, T095 → T096 → T098, T099. T097 at any time. T100 needs all of them. T101 can be decided at any time.
- **Polish** comes last: T104 → T105 → T106. T102 and T103 can be done earlier.
- The **(user)** tasks block only this: T001 all C# work, T051 the app projects, T050 the first pull request, T100 the finished Story 5. The others (T049, T078, T087, T093, T101) can wait while the next phase goes on.

## Parallel examples

- **Setup**: T002, T003, T004 and T006 together.
- **Phase 2**: T007 beside T010. After T011: T012, T015, T016 and T017 together.
- **Story 1**: all seven test files (T020 to T026) together after T019. Then T027 to T031 and T036, six separate parts of the server. T041 and T042 beside them: the deploy needs nothing from the server's code. After the switch: T045, T046 and T047.
- **Phase 4**: the web part (T055 to T061) beside the C# part (T062 to T067); they meet in `app/bridge-examples.json`. Inside: T058, T059 and T060; T064 and T066.
- **Story 2**: T068, T072 and T073 together.
- **Story 3**: T080, T081 and T082 together.
- **Story 4**: T088 beside T090.
- **Story 5**: T094, T095 and T097 at the same time.
- Phase 4 can start beside Story 1 as soon as Phase 2 is finished. The two share only `web-client/` comments (T045).

## Implementation strategy

1. **MVP: Story 1** (T001 to T050). The website on a C# server, with every answer compared. It can be deployed and used without the apps.
2. **Story 2** gives the first app. It includes Phase 4, which all later stories use.
3. **Story 3** adds what Android does differently: the microphone, saving, Back and the screen.
4. **Stories 4 and 5** complete the apps. Story 5 may also come before Story 4, for a package without the video progress.
5. After every phase: run its tests, tell the user what was checked and what only they can check, and commit. Pushing, installing and deploying need their word.
