---
description: "Tasks for the C# server, and the apps for Windows, Android, Mac and iPhone"
---

# Tasks: C# server, and apps for Windows, Android, Mac and iPhone

**Input**: Design documents from `specs/008-csharp-maui/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Included. The 79 server tests have to move with the server, and the C# server is checked against recorded answers of the Node server (research R2).

**Organization**: Phases 1 to 3 replace the server. Phases 4 and 5 make the Windows app. Phases 6 to 9 add Android, video, packages and the last checks. Each of these three parts is one pull request. Phases 10 to 14 are the fourth: the Mac, iPhone and iPad apps. Phases 15 and 16 are the fifth: the section for downloads. Pull request #6 brought all of this to `main` at once. Phases 17 to 19 are the next one: no app builds on GitHub, and downloads from the owner's server. They need nothing from Phases 10 to 14 except the Mac's file (T181).

**Status**: Phases 10 and 11 are begun (done: T108 and T110 to T117). Phases 12 to 14 are not started. Phases 15 and 16 are done. Phases 17 and 19 are done, and Phase 18 up to T176. T177 to T181 need the user. Phases 1 to 9 are done, except the tasks for the user: T049 and T050 (Story 1), T078 (Story 2), T087 (Story 3), T093 (Story 4), T100 and T101 (Story 5), and T103, which waits for their answer. The workflows of T098 and T113 ran for pull request #6: Android passed, Windows failed because the app's page did not answer within 30 seconds on GitHub's machine, and Apple's was cancelled. T164 removes both. **(user)** marks the tasks that need the user: an install on their computer, a deploy, a real device, the signing key or a decision.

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
- [ ] T101 [US5] **(user)** Decide about FFTW's licence (research R4 in `specs/008-csharp-maui/research.md`): only own devices, the app's source under the GPL, a paid licence, or the build without FFTW. Until then no package is copied to the server (T179).

**Checkpoint**: both apps can be installed.

---

## Phase 9: Polish

- [X] T102 [P] Add the apps to `README.md` (what they are, folders, commands), and to `docs/adding-a-visualization.md` what a new visualization needs so that it also works in the app: texts through `wording.js`, no address from outside, a run of `npm run build:app`.
- [ ] T103 [P] Ask the user, then correct "23 generative and algorithmic visualizations in your browser" to 29 in `WEB/site.js`. It is in the website's link previews, so it changes the website (FR-001).
- [X] T104 Compare everything with SC-001 to SC-008 in `specs/008-csharp-maui/spec.md` and complete `specs/008-csharp-maui/measurements.md`. Report what is not reached, with its number.
- [X] T105 Look through all new files for what must not be in a public repository: keys, email addresses, paths of a computer, packages, FFTW's binaries. Remove code that is not used. Run `git status --ignored` and check that `.gitignore` covers what the builds leave behind.
- [X] T106 Run everything once more: `dotnet test --solution BrainHarness.slnx`, `npm run test:all`, `npm run build` and `npm run build:app` in `web-client/`, and the scripts in `app/checks/`. Report each failure with its output.

---

## Phase 10: Setup for the Apple apps

**Purpose**: a place where Apple's tools run, FFTW for these systems, and a project that can build them. Phases 10 to 14 were added on 2026-12-31 and are the fourth pull request. **(Mac)** marks the tasks that need the user's Mac. All others can be done and tested on Windows.

- [ ] T107 **(user)** Decide two things (research R26 and R31 in `specs/008-csharp-maui/research.md`). 1: the Mac for building, with macOS 26.6 or later and Xcode 27.3; GitHub's is no longer used (T164). 2: the Apple account for a real iPhone: a free one (the app must be installed again every 7 days) or a paid membership. Without 2, everything up to T141 can still be done.
- [X] T108 [P] Bring the design up to date with research R25 to R32, in `specs/008-csharp-maui/`: `plan.md` (target systems, folders, fourth pull request), `contracts/build-and-packages.md` (§ Projects, § FFTW, § App, § Packages, § App workflow), `contracts/app-bridge.md` (`hello` also with `mac` and `ios`; the page's address, rule 9; the check port), `contracts/app-web-build.md` (the microphone texts of T116), `contracts/sound-library.md` (§ Analyzers, point 3: the files on Apple systems), `data-model.md` § 6 (two more columns, after FR-032) and `quickstart.md` (§ Story 6 and § Story 7, with the steps by hand that T133 and T142 use).
- [ ] T109 **(user)** After a yes from the user, install the compilers for the two apps: on Windows, as administrator, `dotnet workload install maui-ios maui-maccatalyst --version 11.0.101.2`; on their own Mac, if T107 chose it, the .NET SDK of `global.json`, Node 24, CMake, Ninja, the same workloads and `dotnet tool install --global PowerShell`. The workloads already there stay: `dotnet workload list` shows four on Windows afterwards.
- [X] T110 [P] Extend `native/fftw/build.ps1` with the targets `apple` and `macos` (research R29). Common options as today; `-DCMAKE_MACOSX_RPATH=ON`; no SSE options for ARM64. `apple` builds five libraries: `ios-arm64` (`-DCMAKE_SYSTEM_NAME=iOS`, sysroot `iphoneos`, `-DCMAKE_OSX_DEPLOYMENT_TARGET=17.0`), the simulator for `arm64` and `x86_64` (sysroot `iphonesimulator`), and Mac Catalyst for both (sysroot `macosx`, C flags `-target <arch>-apple-ios17.0-macabi`). It joins the pairs with `lipo`, wraps each result as `fftw3f.framework` with an `Info.plist` and the id `@rpath/fftw3f.framework/fftw3f` (for Mac Catalyst with the folder `Versions/A`, its links and the id `@rpath/fftw3f.framework/Versions/A/fftw3f`), and makes `out/apple/fftw3f.xcframework` with `xcodebuild -create-xcframework`. `macos` makes `out/macos/libfftw3f.dylib` for both processors. Keep the checks on SHA-256, exported functions (`nm -gU`) and the folder's name for every file. On another system than a Mac: a clear error. The targets of today must give the same files as before. *(They do. The new ones were tried on Windows only with stand-ins for Apple's tools; their first real run is in T124.)*
- [X] T111 In `native/fftw/Fftw.targets`: for `ios` and `maccatalyst` add `NativeReference` with `Kind="Framework"` for `out/apple/fftw3f.xcframework`; for programs without a system in their framework that are built on a Mac, copy `out/macos/libfftw3f.dylib` beside them. `CheckFftw` names the command for each. Windows, Android and Linux stay as they are. On Windows the code for Apple systems compiles without the framework, because it cannot be made there.
- [X] T112 In `app/Maui/BrainHarness.App.csproj`: on a Mac, and on Windows only with `-p:Apple=true`, `TargetFrameworks` is `net11.0-maccatalyst;net11.0-ios` **instead of** the others, so nobody needs four workloads for one app. `SupportedOSPlatformVersion` 17.0 for both. Mac: `RuntimeIdentifiers` `maccatalyst-arm64;maccatalyst-x64`, in Debug only the Mac's own processor. iPhone: `ios-arm64`, in Debug `iossimulator-arm64`. Compile `Platforms/Apple/**/*.cs` for these two only, with MAUI's `MauiPlatformSpecificFolder`. `-p:Apple=false` builds for Android on a Mac. Check: `dotnet build app/Maui -f net11.0-windows10.0.19041.0` and `-f net11.0-android` work as before on Windows.
- [X] T113 Write `.github/workflows/app-apple.yml`: runner `xcode-27`, first step `sudo xcode-select -s /Applications/Xcode_27.3.app`. It starts for pull requests and pushes to `main` with the paths of `app.yml`, for pushes to `apple/**`, and by hand (which GitHub offers only once the file is on `main`). Steps: SDK, Node 24, the two workloads with `--version 11.0.101.2`, FFTW from a cache or `build.ps1 apple` and `macos`, `tests/Audio.Tests` and `tests/App.Tests` with `REQUIRE_NATIVE=1`, `npm ci` and `npm run build:app`. Later tasks add their checks here. **It uploads no package** (FR-027, FR-034); logs and pictures of a failed check may be uploaded. *(Its sound tests can only pass with T115, which teaches `FftwNative` the names on a Mac. It has not run yet.)*

**Checkpoint**: on a Mac, FFTW is built and the C# tests pass. Windows and Android build as before.

---

## Phase 11: Foundational for both Apple apps (blocks Stories 6 and 7)

**Purpose**: everything that the Mac and the iPhone app share, and the proof that the studio runs in Apple's web view.

### Without a Mac

- [X] T114 [P] Change `app/Core/Bridge/PageAddresses.cs`: the origin is `app://0.0.0.1/` on iOS and Mac Catalyst and `https://0.0.0.1/` elsewhere, and a second form of `For` and `IsOwn` takes the origin, so that Windows can test both. First extend `tests/App.Tests/SystemRulesTests.cs`: every row of today also with the scheme `app`, and each origin refuses the other's addresses.
- [X] T115 [P] In `audio/FftwNative.cs` add the files for Apple systems: `libfftw3f.dylib` for the tests on a Mac, and inside the apps `fftw3f.framework/fftw3f`, looked for with `@rpath/`, in `Frameworks/` beside the program (iPhone) and in `../Frameworks/` (Mac). The error still names every place that was tried. Test the list of names for each system in `tests/Audio.Tests/AnalyzerTests.cs`.
- [X] T116 [P] Teach the page the two systems, tests first in `WTESTS/app/host.test.js` and `bridge.test.js`. `WEB/app/bridge.js`: `platform()` is also `mac` or `ios`; without `hello` it is guessed from `iPhone`, `iPad` or `Macintosh` in the web view's name; an iPad may call itself `Macintosh`, so a touch screen decides. `WEB/app/wording.js`, `mic-denied`: Mac "The app may not use the microphone. Allow it in System Settings, Privacy & Security, Microphone."; iPhone and iPad "The app may not use the microphone. Allow it in Settings, under Visualization Playground." `busy` on the iPhone: "Another app is using the microphone. Close it, then try again." Add both systems to `app/bridge-examples.json` and to the comments in `app/Core/Bridge/IDevice.cs` and `Messages.cs`.
- [X] T117 [P] Write `app/Core/Listening/SampleRing.cs`: a ring for one writer and one reader, with memory made beforehand. Writing never waits, locks or allocates; when it is full, the new block is dropped and counted. Each block keeps its channels, its rate and the time of its last sample, and lies in one piece, so that the callback can copy straight into it (`Begin`, `Commit`; on the other side `TryRead`, `Release`). Test in `tests/App.Tests/SampleRingTests.cs`: order, wrap-around, full, two threads at once with every sample compared, no memory allocated.
- [ ] T118 Write the start of both apps. `app/Maui/Platforms/MacCatalyst/` and `app/Maui/Platforms/iOS/`: `Program.cs`, `AppDelegate.cs` and `Info.plist` each, as in MAUI's template. Both: `NSMicrophoneUsageDescription` "The visualizations move with your voice. The sound stays on this device.", and one window only. iPhone: `UIDeviceFamily` 1 and 2, all four directions, `NSPhotoLibraryAddUsageDescription`, `UIFileSharingEnabled` and `LSSupportsOpeningDocumentsInPlace`. Mac: `NSDownloadsFolderUsageDescription`, and `Entitlements.plist` with `com.apple.security.device.audio-input` and `com.apple.security.cs.allow-jit`, without a sandbox (research R31).
- [ ] T119 Write `app/Maui/Platforms/Apple/AppleWebView.cs`, the Apple part of `StudioPage` (research R27, R28). `Problem()` is null. `Prepare` sets a navigation delegate (`DecidePolicy` allows only `PageAddresses.IsOwn`; `ContentProcessDidTerminate` calls `Restart`) and a UI delegate (`CreateWebView` gives null, `RequestMediaCapturePermission` refuses), both kept in a field because the web view does not hold them, and adds the two rules with `CompileContentRuleList`. `Watch` uses `Window.Stopped` and `Resumed`, as on Android. `CreateSaver` gives a `FolderFileSaver` in the app's documents, until T126 and T135.
- [ ] T120 [P] Write `app/Maui/Platforms/Apple/AppleMicrophone.cs` (research R30): permission through `AVAudioApplication.RequestRecordPermission`; session category Record, mode Measurement, 5 ms blocks as a wish; `AVAudioEngine` with an `AVAudioSinkNode` (`CreateRealtimeSafe` from system 27 on, otherwise the constructor) whose callback only writes into the `SampleRing` of T117, one channel after the other; the app's own thread averages them to one channel and calls the listener. Time of the last sample: `AVAudioTime.SecondsForHostTime(HostTime)` plus the block's length, against `NSProcessInfo.ProcessInfo.SystemUptime`. Codes: refused → `mic-denied`, no input → `mic-missing`, the session cannot be activated → `busy`, later errors → `lost`. When the engine's configuration changes (another microphone, another rate) it starts again by itself. `StopAsync` returns only when the thread has ended and the session is inactive, so the system shows no microphone sign.
- [ ] T121 [P] In `app/Maui/MauiDevice.cs` add the platforms `mac` and `ios`. Write `app/Maui/Platforms/Apple/AppleDevice.cs`: `SettingsFiles` with the type `public.json` for both. `SetFullScreen` returns false until T125 and T134.
- [ ] T122 Write `app/Maui/Platforms/Apple/CheckPort.cs`, compiled only with `CHECKS` (research R32). With `BH_PORT=<number>` it listens on 127.0.0.1 only. One line of JSON in, one out: `{ id, body, args }` runs in the page with `CallAsyncJavaScript` and gives `{ id, value }` or `{ id, error }`; `{ id, native }` minimises, hides, brings back or closes the window, or gives the number of the web view's process. `BH_NO_POLICY=1` serves the page without its policy, so that the other two layers of R28 can be tried alone. Add `BH_PORT`, `BH_NO_POLICY` and `CheckPort` to `tests/App.Tests/ReleaseTests.cs`.
- [ ] T123 Prepare `app/checks/` for a page without DevTools. New `app/checks/webkit.mjs`: `connect(port)` gives a page with the calls of `devtools.mjs` (`run`, `until`, `open`, `click`, `press`, `text`, `close`), and a `watch` that collects errors, refused addresses and loaded files from a script it puts into each page. In `studio.mjs` take the page's address from the page, and move what needs DevTools (`Page.setBypassCSP`, `Page.crash`, the 403) into `windowsApp.mjs` and `emulator.mjs` as functions that the scripts hand over. New `app/checks/appleApp.mjs`: starts the Mac app, or the app in a simulator (`xcrun simctl`, variables as `SIMCTL_CHILD_BH_…`), with a free port and a folder of its own, and stops only what it started. Check on Windows: `node app/checks/windows.mjs` and `node app/checks/android.mjs` pass as before.

### The first start

- [ ] T124 **(Mac)** First let `native/fftw/build.ps1 apple` and `macos` run for the first time, then `tests/Audio.Tests` and `tests/App.Tests` with `REQUIRE_NATIVE=1`. Build both apps in Debug and start them with `app/checks/appleApp.mjs`, the iPhone app in a simulator. Show each point of research R32: the page loads from `app://` with its policy; a worker starts; WebGL 2 is there, with the extensions that `WEB/studio/visualizations/_shared/gpu/context.js` asks for; FFTW is found; the port answers; 86 spectra a second arrive from the generated tone. Then open all 29 visualizations once and list those that fail. **Stop here if one of these points cannot be had, and tell the user what it means**, before anything is built on it. Write the results into `specs/008-csharp-maui/measurements.md`, and correct R25 to R32 where they were wrong.

**Checkpoint**: the studio runs in Apple's web view on both systems, fed by the app's own FFTW.

---

## Phase 12: User Story 6 - The Mac app (Priority: P6)

**Goal**: the studio as a Mac app, offline, with the Mac's folders, full screen and a package.

**Independent test**: `node app/checks/mac.mjs` passes on a Mac without one request to the outside, and with the network off the user's voice moves the dunes.

- [ ] T125 [P] [US6] Write `app/Maui/Platforms/MacCatalyst/MacWindow.cs`: the first size 1280 × 860, never larger than the screen, at least 380 × 480 (`UIWindowScene.RequestGeometryUpdate`). Full screen with `toggleFullScreen:` on the window's `NSWindow`, read back from `UIWindowScene.FullScreen`; `screen` is also sent when macOS ends it (`NSWindowDidEnterFullScreenNotification`, `NSWindowDidExitFullScreenNotification`). `SetFullScreen` answers only when the change is finished.
- [ ] T126 [P] [US6] Write `app/Maui/Platforms/MacCatalyst/MacFolders.cs`: Pictures, Movies and Downloads of the person, each with the folder `Visualization Playground`, for `FolderFileSaver`. When macOS refuses a folder, the page says `denied`. The place is shown as `Pictures/Visualization Playground`.
- [ ] T127 [US6] In `app/Maui/Platforms/MacCatalyst/MacWindow.cs` tell the session when the window is minimised or hidden and when it is back. First see on a Mac whether `Window.Stopped` and `Resumed` already come; if not, use `NSWindowDidMiniaturizeNotification`, `NSWindowDidDeminiaturizeNotification`, `NSApplicationDidHideNotification` and `NSApplicationDidUnhideNotification`. Closing the window turns the microphone off, and a click in the Dock opens a new window with the studio.
- [ ] T128 [US6] Write `app/checks/mac.mjs`: `checkStudio`, `checkHiding` (minimised, and hidden), `checkSignal`, and the web view's process ended with `kill`. More steps: a request, a new window and a page from outside are refused without the page's policy; full screen ended by macOS's own way; the window closed and opened again; the app still runs.
- [ ] T129 [P] [US6] Add `mac` to `app/checks/video.mjs` (10 seconds, `--minute`, 60 MB, cancel, another page). If a file of 60 MB takes more than 30 seconds in messages, tell the user before a quicker way is built.
- [ ] T130 [P] [US6] Extend `app/licences.mjs`: on a Mac it writes `app/licences.apple.txt` from the packages of the two Apple apps, and `--check` compares it. In `web-client/build/appBuild.js`, `VITE_APP_SYSTEM=apple` takes that file as `licences.txt`. Test in `WTESTS/app/licences.test.jsx`. `app/licences.txt` stays as it is.
- [ ] T131 [US6] Add `mac` to `app/pack.ps1`: FFTW, the studio with `VITE_APP_SYSTEM=apple`, `dotnet publish -f net11.0-maccatalyst -c Release` for both processors, the hardened runtime with the entitlements of T118, then `app/packages/VisualizationPlayground-<version>-mac.dmg` with a link to Applications (`hdiutil create`). `APPLE_SIGN_IDENTITY` names a Developer ID, and `APPLE_NOTARY_PROFILE` a stored `notarytool` profile; without them the app is signed for this computer only. `-WithoutFftw` works as for the others. Write `app/checks/applePackage.mjs`, which must pass before the package counts: `codesign --verify --deep --strict`, exactly the entitlements of T118, both processors in every library (`lipo -archs`), FFTW and its licence inside or, without FFTW, nowhere named, no `sk-ant-`, no check mode, no folder of this computer, and a start from the opened `.dmg` in another place.
- [ ] T132 [US6] **(Mac)** Run T128, T129 with `--minute`, and T131 with and without FFTW. Start the Release app and try every button, because trimming can break what works in Debug. Correct what fails. Write the numbers into `specs/008-csharp-maui/measurements.md`, with the size, the time until the page answers and the speed of the fluid, the dunes, the kaleidoscope and the Mandelbrot set beside Safari on the same Mac.
- [ ] T133 [US6] **(user)** Install the package on a real Mac and try it with the network off and a real microphone: `specs/008-csharp-maui/quickstart.md` § Story 6. Watch whether a normal voice is loud enough (research R30).

**Checkpoint**: a complete Mac app that can be installed. The iPhone app is not needed for it.

---

## Phase 13: User Story 7 - The iPhone and iPad app (Priority: P7)

**Goal**: the same app on an iPhone and an iPad, with Photos, the Files app, calls and the whole screen.

**Independent test**: `node app/checks/ios.mjs` passes in the simulators of an iPhone and an iPad, and the user tries it on a real iPhone in flight mode.

- [ ] T134 [P] [US7] Write `app/Maui/Platforms/iOS/PhoneScreen.cs`: full screen hides the status bar and the bar at the bottom (MAUI's `SetPrefersStatusBarHidden` and `SetPrefersHomeIndicatorAutoHidden`) and uses the area around the camera (`SafeAreaEdges.None`); otherwise the page stays clear of them and of the keyboard. The screen stays on only while the app is visible.
- [ ] T135 [P] [US7] Write `app/Maui/Platforms/iOS/PhotosFileSaver.cs`: pictures and videos are first written to a temporary file with the size and free-space checks of `FolderFileSaver`, then given to Photos with `PHAssetCreationRequest` under their own name, with the permission only to add; the temporary file goes in every case. Shown as `Photos`; refused is `denied`. Settings and data go into the app's documents, shown as `Files, Visualization Playground`.
- [ ] T136 [P] [US7] In `app/Maui/Platforms/Apple/AppleMicrophone.cs` handle what happens on a phone: an interruption (a call, Siri, an alarm) makes the sound quiet, and its end starts the engine again; headphones and Bluetooth plugged in or removed start it again at the new rate; `MediaServicesWereReset` gives `lost`, with Try again. Put the decision which event leads to what into `app/Core/Listening/Interruptions.cs`, without Apple's types, and test it in `tests/App.Tests/InterruptionsTests.cs`: also an end without a beginning, and a stop during a call.
- [ ] T137 [US7] In `app/Maui/Platforms/Apple/AppleWebView.cs` turn on `AllowsBackForwardNavigationGestures` on the iPhone and iPad only, so that a swipe from the left edge goes back (FR-030). Look at the page in the simulators for what only Safari does: zooming in on a text field, bouncing beyond the page's end, the rounded corners, drawing with a finger near the left edge. Correct it in `WEB/app/app.css`, so the website stays the same.
- [ ] T138 [US7] Write `app/checks/ios.mjs [iPhone|iPad]`: makes a simulator of its own (`xcrun simctl create`) with the newest iOS and removes it at the end. `checkStudio`, `checkSignal`, `checkHiding` (another app in front, then back), the web view's process ended, the three refusals of T128, full screen upright and sideways, and a picture, a video and a settings file in Photos and in the app's folder. Run it for one iPhone and one iPad.
- [ ] T139 [P] [US7] Add `ios` to `app/checks/video.mjs`, in the simulator.
- [ ] T140 [US7] Add `ios` to `app/pack.ps1`: `dotnet publish -f net11.0-ios -c Release -r ios-arm64` with `APPLE_SIGN_IDENTITY` and `APPLE_PROFILE`, to `app/packages/VisualizationPlayground-<version>.ipa`. `-TestKey` builds without a signature, only to look at it. `applePackage.mjs` also checks the `.ipa`: only the permissions microphone and adding to Photos, ARM64 only, FFTW as a signed framework, and that the profile belongs to the app. The build stops with one clear sentence when the identity or the profile is missing or has ended.
- [ ] T141 [US7] **(Mac)** Run T138 and T139 with `--minute`, and T140 with `-TestKey`, with and without FFTW. Build the trimmed Release app once for the simulator with `-p:Checks=true` and run `ios.mjs` on it. Write the numbers into `specs/008-csharp-maui/measurements.md`.
- [ ] T142 [US7] **(user)** With the account of T107 and `docs/app.md`: make the signing identity in Xcode, build the package, install it on a real iPhone and try it in flight mode: `specs/008-csharp-maui/quickstart.md` § Story 7, with a call, headphones, a 60-second video (SC-007) and an update over the installed app. Note how smooth the fluid, the dunes, the kaleidoscope and the Mandelbrot set are, and how warm the phone gets.

**Checkpoint**: fourth pull request. The studio runs on all four systems.

---

## Phase 14: Polish for the Apple apps

- [ ] T143 [P] Extend `docs/app.md`: what is needed on a Mac, building and starting both apps, the check mode, `app/pack.ps1 mac` and `ios`, making the signing identity, installing on a Mac (allowing the app once in System Settings) and on an iPhone (the 7 days of a free account), updates, `ApplicationVersion` for iOS too, and FFTW's licence with Apple's store. Every step that was not tried says so.
- [ ] T144 [P] Name four systems instead of two where it is said: `README.md`, `docs/adding-a-visualization.md`, `server/media.config.jsonc` (comments only), `app/Core/BrainHarness.App.Core.csproj`, `web-client/build/appBuild.js`, `web-client/vite.app.config.js`, `WEB/studio/core/host.js`, and what `git grep -niE "windows and android|both apps|two apps"` still finds outside `specs/`. Where a sentence is only about Windows and Android, it stays.
- [ ] T145 Compare both apps with FR-029 to FR-034, SC-009 and SC-010 in `specs/008-csharp-maui/spec.md`, and complete `specs/008-csharp-maui/measurements.md`. Report what is not reached, with its number, and what only a real device can show.
- [ ] T146 Look through all new files for what must not be in a public repository: certificates, profiles, team numbers, Apple accounts, names in the signature, paths of a computer, packages. Add `*.p12`, `*.mobileprovision`, `*.provisionprofile` and `*.p8` to `.gitignore`. Remove code that is not used.
- [ ] T147 Run everything once more: `dotnet test --solution BrainHarness.slnx`, `npm run test:all`, `npm run build` and `npm run build:app` in `web-client/`, `app/checks/windows.mjs`, `android.mjs` and `video.mjs` on Windows, and `mac.mjs`, `ios.mjs` and `video.mjs` from `app/checks/` on the Mac. The website's build has the same texts and addresses as before Phase 10. Report each failure with its output.

---

## Phase 15: Foundational for the downloads (blocks Story 8)

**Purpose**: one list of what is published, and a script that is the only one to write it. Phases 15 to 17 were added on 2026-12-31. As long as the list is empty, the website looks as it does today, so everything up to T158 can be merged before the decision about FFTW's licence (T101).

- [X] T148 [P] Bring the design up to date in `specs/008-csharp-maui/`. `research.md`: R33, the files are in a release of this repository on GitHub, because each may be up to 2 GiB without a limit on traffic ([GitHub](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)), while `.github/workflows/deploy-web-client.yml` removes from the website's folder everything that is not in its build (`rsync --delete`); the list is a file of the website and not a question to GitHub's API, so that a visitor's browser asks nobody else (FR-038). `contracts/app-web-build.md`: the sixth pair in § Swapped modules and the two new texts in § Checks on the finished build (T154). `contracts/build-and-packages.md`: § Downloads with the list and the script of T150, and that `PUBLISH_PACKAGES` stays off: the release is made by hand. `data-model.md`: the entry of T149. `plan.md`: the new files, the fifth pull request. `quickstart.md`: § Story 8 with the steps of T161.
- [X] T149 [P] Create `WEB/studio/downloads.json` with `[]`. One entry for each file: `{ "system": "windows" | "android" | "mac", "kind": "installer" | "zip" | "apk" | "dmg", "version": "1.0.0", "name": "<file name>", "bytes": <number>, "sha256": "<64 hex digits>" }`. The address is not in it, because it follows from the entry: `https://github.com/maahyarazad/brain-harness/releases/download/app-v<version>/<name>`.
- [X] T150 Write `app/release.mjs`, tests first in `WTESTS/app/release.test.js` (`@vitest-environment node`). It never publishes anything itself.
  - `node app/release.mjs [--with-fftw]` takes the version from `app/Maui/BrainHarness.App.csproj` and its packages from `app/packages/`: `….msi`, `….zip`, `….apk` and `…-mac.dmg`. Without the option only names with `-without-fftw` count, with it only names without that part (FR-039). A package with `-test-key` is never taken (one is in the folder today), nor an `.ipa` or another version. At the end the script names each system for which it found nothing, and why.
  - It writes size and SHA-256 into `WEB/studio/downloads.json`, in the order Windows installer, Windows ZIP, Android, Mac. Entries of systems without a new package stay, so the Mac can follow later. What is published is the list of the last commit, so the script can run again before the release. If a published file has another SHA-256 now, it stops: such a file never changes, a new one needs a new version.
  - It then prints, without running it, the command to publish: `gh release create app-v<version> <files> --target <commit>`, or `gh release upload` when the published list already has that version.
  - `node app/release.mjs --check` downloads every address of the list and compares size and SHA-256.

**Checkpoint**: `npm test` passes in `web-client/`, and the website and both apps are unchanged.

---

## Phase 16: User Story 8 - Download the apps from the website (Priority: P8)

**Goal**: a section "Get the app" on the website, which no app contains.

**Independent test**: with an example list the website shows the section, and `npm run build:app` gives exactly the same files as with an empty list.

### Tests (write first; they must fail)

- [X] T151 [P] [US8] Write `WTESTS/studio/downloads.test.jsx` for the website, with the list replaced by `vi.mock`. Empty: two links in the header, and `/studio?view=apps` shows the catalog. Complete: the third link "Get the app", marked as the current page there; four downloads with the right addresses, sizes such as "96 MB" and versions; the visitor's system first for the browser names of Windows, Android and a Mac, and the usual order for an iPhone and for an iPad that calls itself `Macintosh`; the back link leads to the catalog. Without the Mac's file: no word about a Mac. `fetch` is never called.
- [X] T152 [P] [US8] Write `WTESTS/app/downloads.test.jsx` for the apps: a complete list, and `studio/components/Downloads.jsx` replaced by `app/NoDownloads.jsx` as in `WTESTS/app/licences.test.jsx`. Two links in the header, none to GitHub, and `/studio?view=apps` shows the catalog. In `WTESTS/app/swaps.test.js` add that neither `studio/components/Downloads.jsx` nor `studio/components/downloads.css` nor `studio/downloads.json` is among the app's modules.

### Implementation

- [X] T153 [US8] Write `WEB/studio/components/Downloads.jsx` and beside it `downloads.css`, which only this component imports, so that the apps do not get the styles either. It exports `HAS_DOWNLOADS` (the list is not empty), `DOWNLOADS_LINK` (the text "Get the app") and, as default, the section: the heading `DOWNLOADS_LINK`; one sentence that the app works without a network and analyses the microphone's sound on the device; a card for each system in the list, the visitor's own first (`navigator.userAgentData?.platform`, otherwise `navigator.userAgent`; a Mac with a touch screen is an iPad). Each card: the oldest system as in `build-and-packages.md` § App; ordinary links as buttons, for Windows the installer first and the ZIP second; how to install and which warning comes, after `docs/app.md`; the SHA-256 in a `<details>`. One line at the end says that there is no download for iPhone and iPad, and that the website works there. Texts in the plain style of the rest, and no promise for a system without a file.
- [X] T154 [US8] Keep it out of the apps. Write `WEB/app/NoDownloads.jsx`: `HAS_DOWNLOADS = false`, `DOWNLOADS_LINK = null`, and a default that shows nothing. In `web-client/build/appBuild.js` add `"studio/components/Downloads.jsx": "app/NoDownloads.jsx"` to `SWAPS`, and correct "five modules" in its comment. In `web-client/build/checkAppBuild.js` add `Get the app` and `releases/download` to `FORBIDDEN`; addresses at `github.com` are refused there already.
- [X] T155 [US8] In `WEB/studio/StudioPage.jsx` add `DOWNLOADS_LINK` as the third link of the header, only with `HAS_DOWNLOADS`, and show `Downloads` for `view=apps` with the same back link as "My visualizations". Without `HAS_DOWNLOADS` that address shows the catalog. `current` becomes `"apps"` there. Never write the text "Get the app" into this file: it is also in the apps, and the check of T154 would fail, as it should. T151 and T152 pass.
- [X] T156 [US8] Look at the section and the header in a browser with an example list: 320, 360, 720 and 1280 pixels wide, light and dark, with the keyboard, and with larger text. Three links beside "Motion" must not run out of the screen; correct it in `WEB/studio/studio.css` only if they do, without changing how two links look in the apps. Put the list back to `[]` afterwards.
- [X] T157 [US8] Add a step "no downloads in the app" to `checkStudio` in `app/checks/studio.mjs`, which every system's script uses: exactly two links in the header, no link to another website, and `/studio?view=apps` shows all cards of the catalog. Then prove FR-036: run `npm run build:app` once with `[]` and once with an example list, and compare `web-client/dist-app/`: same names, same bytes. Put the list back to `[]`, then run `npm test`, `node app/checks/windows.mjs` and `node app/checks/android.mjs`.
- [X] T158 [P] [US8] Extend `docs/app.md`: § Releasing (make the packages, `app/release.mjs`, publish, `--check`, then merge the list, in this order, because the website must never point to a file that is not there), taking a version back, and in § Install on Windows how a stranger compares the SHA-256, because "only with a file that you made yourself" no longer fits everyone. Bring § Giving the apps to others up to date. Name the section in `README.md`, beside what it says about the apps.

**Checkpoint**: everything is built, and with the empty list the website looks as before.

*T159 to T163 were replaced on 2026-12-31, before they were started: the files go to the owner's own server now, not into a release on GitHub (T168 to T182). Their numbers are not used again.*

---

## Phase 17: Setup - GitHub builds no apps, and nothing starts on a push

**Purpose**: added on 2026-12-31. The user: "just remove the the deploy native apps jobs and then also remove the job execution on push". The website's two deploys stay, and are started by hand. This phase stands alone: it can be finished and merged without Phase 18.

- [X] T164 On a new branch from `main`, delete `.github/workflows/app.yml` and `.github/workflows/app-apple.yml`. The tests of the sound library and of the app's logic still run: `.github/workflows/deploy-server.yml` tests all of `BrainHarness.slnx`. `app/pack.ps1`, `app/checks/` and `native/fftw/build.ps1` stay, because the owner builds with them.
- [X] T165 [P] In `.github/workflows/deploy-server.yml` and `.github/workflows/deploy-web-client.yml` remove `push` with its branches and paths, and correct the comments at the top. `workflow_dispatch` stays in both. `pull_request` stays in the first, where it only runs the tests, and in `.github/workflows/gpu-tests.yml`, which has no `push`. Check: read each file with a YAML parser and list its triggers; no workflow has `push`, and the condition `github.event_name != 'pull_request'` still guards the deploy.
- [X] T166 [P] Correct the guides. `README.md`: the row `.github/workflows/` and the sentence "Pushing to `main` deploys". `docs/deploy.md`: the column "Runs when", and § 3, which now says that a merge changes nothing on the website until **Actions → Deploy server / Deploy web client → Run workflow**, and which of the two is needed for which folders. `docs/app.md`: § GitHub goes, with `PUBLISH_PACKAGES` and the three signing secrets.
- [X] T167 [P] Bring the design up to date in `specs/008-csharp-maui/`. `spec.md`: a clarification with the user's words; User Story 5 and its third scenario without "GitHub builds them"; FR-026 and FR-034 become "The owner builds and checks the apps on their own computer, the Apple apps on their own Mac. No GitHub workflow builds them"; FR-027 without the sentence about workflow uploads. `contracts/build-and-packages.md`: § Server deploy, point 1; § App workflow and § Apple workflow go. `research.md`: a note at R4 and R26 that GitHub's Mac is no longer used. `plan.md`: the line with the workflows. `quickstart.md`: § Story 5, step 4. Check: `git grep -nE "app\.yml|app-apple|PUBLISH_PACKAGES"` finds only finished tasks and notes about the past.

**Checkpoint**: a push and a merge start no build and no deploy. Both deploys still work by hand.

---

## Phase 18: User Story 8 - Downloads from the owner's server

**Goal**: "Get the app" is on the website, and offers what the owner has copied to their server. A new package needs no deploy of the website.

**Independent test**: with a folder of packages and its list, the website shows them and each file can be downloaded; without them it says so. The studio built for the apps has the same bytes as before this phase.

### Tests (write first; they must fail)

- [X] T168 [P] [US8] Rewrite `WTESTS/studio/downloads.test.jsx`. The header always has the third link. The list is asked for once, at `/downloads/downloads.json`, and only when the section opens. A complete list: the same cards as today, with links to `/downloads/<name>`. Status 404 or `[]`: "The apps can't be downloaded yet." No network, status 500, or a text that is not a list: "The list of downloads couldn't be loaded." with Try again, which works. An entry with an unknown system or kind, or with a name that does not match `^VisualizationPlayground-[0-9A-Za-z.-]+$`, is left out, so that a broken list never makes a strange link.
- [X] T169 [P] [US8] Rewrite `WTESTS/app/release.test.js` for the script of T172. The choice of packages stays as tested. New: the published list comes from the live site; 404 means that nothing is published; any other failure stops the script, because an empty list would lose the other systems; the folder gets the new files and the list; the printed commands copy the list last.
- [X] T170 [P] [US8] In `WTESTS/app/downloads.test.jsx` replace the mocked list by a `fetch` that must never be called. In `WTESTS/app/swaps.test.js` remove `studio/downloads.json` from the names. Both apps keep two links, and `/studio?view=apps` shows the catalog.

### Implementation

- [X] T171 [US8] Let the website read the list. First run `npm run build:app` in `web-client/` and keep a copy of `web-client/dist-app/` for T173. `WEB/studio/core/downloadAddress.js`: the folder `/downloads/`, the list `/downloads/downloads.json` and the address of a file; the tag and GitHub's address go. `WEB/studio/components/Downloads.jsx`: `HAS_DOWNLOADS` is `true`, and the section loads and checks the list as in T168, with the message in a `role="status"`. Delete `WEB/studio/downloads.json`. The entries keep their form (`data-model.md` § 9).
- [X] T172 [US8] Change `app/release.mjs`. It reads the published list from `https://visualization-playground.space/downloads/downloads.json` and writes into `app/packages/website/` (ignored by git) the new packages and `downloads.json`. It then prints, without running them, three commands with `<your-key.pem>` as a placeholder: `ssh … mkdir -p /var/www/brain-harness/downloads`, `scp` for the packages, and **last** `scp` for the list, so the website never names a file that is not there. A published file never changes, as today. `--check` compares the live list with the one in `app/packages/website/`, then downloads every file and compares size and SHA-256. Everything about `gh` goes.
- [X] T173 [US8] Keep the apps clean. In `web-client/build/checkAppBuild.js` replace `releases/download` by `downloads.json` in `FORBIDDEN`. Then `npm run build:app` gives the same files with the same bytes as the copy of T171, and without the swap in `web-client/build/appBuild.js` it stops.
- [X] T174 [P] [US8] In `deploy/nginx-brain-harness.conf` add `location ^~ /downloads/` with `alias /var/www/brain-harness/downloads/;`. The folder is beside `web-client/` and `server/`, because each deploy replaces what is in those. nginx sends the files itself, so large downloads do not load the C# server. An own `types` block: `.json`, `.zip`, `.apk` as `application/vnd.android.package-archive`, everything else `application/octet-stream`. `Cache-Control: no-cache`, so a new list is seen at once. No listing of the folder. In `deploy/setup-ec2.sh` create the folder. Test with nginx in Docker when Docker runs on this computer: `nginx -t`, the list, a file of 120 MB with and without `Range`, a missing file (404), `/downloads/../server/.env` (never the file). Otherwise say that only the deploy will test it; it puts the old file back when nginx refuses the new one.
- [X] T175 [US8] In `web-client/vite.config.js` add a plugin for development only, beside `thumbnailWriter`, that serves `app/packages/website/` at `/downloads/`, and answers 404 for what is not there. Then look at the section in a browser at 320, 360, 720 and 1280 pixels, light and dark: while loading, with a complete list, with none, and after a failure.
- [X] T176 [P] [US8] Correct the documents. `docs/app.md` § Releasing: make, collect, copy, check; taking a version back (first the list, then the file); removing old files from the server. `docs/deploy.md`: the folder in the picture of the instance, 20 GB free on 2026-12-31, and that Amazon may charge for much traffic (a Windows download is 96 to 121 MB). `README.md`: the section is always there. In `specs/008-csharp-maui/`: `spec.md` (User Story 8, scenarios 1 and 3, FR-035, FR-037, FR-038), `research.md` R33, `contracts/app-web-build.md`, `contracts/build-and-packages.md` § Downloads, `data-model.md` § 9, `plan.md`, `quickstart.md` § Story 8 with the steps of T180.

**Checkpoint**: everything is built. Nothing is public yet.

### Publish

- [ ] T177 [US8] **(user)** After a yes, merge, then start "Deploy server" (the rule of T174) and "Deploy web client" (the section) by hand from `main`. Their runs after the last merge were cancelled, so the live website has no section yet. Check: `https://visualization-playground.space/studio?view=apps` says that the apps can't be downloaded yet, and `/downloads/downloads.json` gives nginx's 404.
- [ ] T178 [US8] **(user)** Make the packages. This needs T101 (**recommended: without FFTW**, because files on a public website go to everyone) and the signing key of T100. `app/pack.ps1 windows -WithoutFftw`, `app/pack.ps1 android -WithoutFftw`, then `node app/release.mjs`. The packages in `app/packages/` today are older than `main`: make them again.
- [ ] T179 [US8] **(user)** Copy them to the server with the commands that T172 printed. **From then on anyone can download the files.** Then `node app/release.mjs --check`.
- [ ] T180 [US8] **(user)** Try it as a visitor: `specs/008-csharp-maui/quickstart.md` § Story 8. Download each file on a Windows computer and on an Android phone, compare the SHA-256, install it with nothing but the page's directions and measure the time (SC-011). Correct in `WEB/studio/components/Downloads.jsx` what the page does not say.
- [ ] T181 [US8] **(user)** Add the Mac when T131 has made the `.dmg` and T133 has shown that it runs on another Mac: `app/pack.ps1 mac` as decided in T101, then T179 again. The warning on the Mac's card in `WEB/studio/components/Downloads.jsx` depends on whether the app is notarized (research R31): try a file that was really downloaded, because macOS treats a copied one differently.

**Checkpoint**: visitors can download the apps, for the Mac as soon as T181 is done.

---

## Phase 19: Polish for the downloads

- [X] T182 Run everything once more: `npm run test:all` (GPU tests with `--maxWorkers=4`), `npm run build` and `npm run build:app` in `web-client/`, `dotnet test --solution BrainHarness.slnx`, `app/checks/windows.mjs` and `app/checks/android.mjs` with Node 24. Compare with FR-035 to FR-039 and SC-011 in `specs/008-csharp-maui/spec.md`, and write the result into `specs/008-csharp-maui/measurements.md`. Report each failure with its output.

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
- **Phase 10** needs only what is built: Phases 4 to 8, but none of their open **(user)** tasks. T110 → T111 → T112 → T113, whose tests pass on a Mac only with T115. T108 at any time before T125. T107 brings the Mac for the **(Mac)** tasks, and T109 lets Windows compile the new code. Without T109 a mistake shows only on the Mac.
- **Phase 11**: T114 to T117 need nothing from Phase 10. T118 needs T112. T119 needs T114 and T118, T120 needs T117 and T118, T121 needs T118. T122 needs T119. T123 needs only today's scripts, and its Mac part T122. All of them and T107 → T124.
- **Story 6** needs T124. T125 → T127; T126 at any time. T125 to T127 → T128, T129. T130 → T131. All → T132 → T133.
- **Story 7** needs T124, not Story 6, except for the package: T140 uses T130 and `applePackage.mjs` of T131. T134 to T137 → T138, T139; T140 → T141 → T142.
- **Phase 14** comes last: T145 → T146 → T147. T143 and T144 can be done earlier.
- The **(user)** tasks block only this: T001 all C# work, T051 the app projects, T050 the first pull request, T100 the finished Story 5. The others (T049, T078, T087, T093, T101) can wait while the next phase goes on. In Phases 10 to 14: T107 blocks every **(Mac)** task, and its second point blocks T142. T109, T133 and T142 can wait. In Phase 18 they block only the publishing, not the section.
- **Phase 15** needs nothing that is open. T149 → T150. T148 at any time before T158.
- **Story 8** needs T149. T151 and T152 → T153, T154 → T155 → T156 → T157. T158 needs T150.
- **Phase 17** needs nothing that is open. T164 to T167 in any order, together one commit.
- **Phase 18**: T168 to T170 → T171 → T172, T173 → T175. T174 at any time. T176 comes after T172 and T174. T167 before T176, because both change the same documents. All of these → T177. T178 needs T100 (the key), T101 and T172. T177 and T178 → T179 → T180. T181 needs T179, T131 and T133.
- **Phase 19**: T182 after T176, before the merge of T177; SC-011 is added after T180. It does not wait for T181.

## Parallel examples

- **Setup**: T002, T003, T004 and T006 together.
- **Phase 2**: T007 beside T010. After T011: T012, T015, T016 and T017 together.
- **Story 1**: all seven test files (T020 to T026) together after T019. Then T027 to T031 and T036, six separate parts of the server. T041 and T042 beside them: the deploy needs nothing from the server's code. After the switch: T045, T046 and T047.
- **Phase 4**: the web part (T055 to T061) beside the C# part (T062 to T067); they meet in `app/bridge-examples.json`. Inside: T058, T059 and T060; T064 and T066.
- **Story 2**: T068, T072 and T073 together.
- **Story 3**: T080, T081 and T082 together.
- **Story 4**: T088 beside T090.
- **Story 5**: T094, T095 and T097 at the same time.
- **Phases 10 and 11**: T108 and T110 beside T114, T115, T116 and T117, six parts that share no file. Then T120 and T121 beside T119.
- **Story 6**: T125 beside T126. Then T129 and T130 beside T128.
- **Story 7**: T134, T135 and T136 together. T139 beside T138. The checks for the iPhone and the iPad run at the same time.
- **Stories 6 and 7** can be done side by side after T124. They share `AppleWebView.cs`, `video.mjs` and `pack.ps1`: change those one after the other.
- **Phase 15 and Story 8**: T148 beside T149. T151 beside T152. T158 beside T153 to T157. All of it can be done beside Phases 10 to 14; both change `web-client/build/appBuild.js` (T130, T154), `app/checks/studio.mjs` (T123, T157) and `docs/app.md` (T143, T158): change those one after the other.
- **Phase 17**: T165, T166 and T167 beside T164: workflows, guides and design share no file.
- **Phase 18**: T168, T169 and T170 together, three test files. T174 beside T171 to T173, because the server's files are apart from the web client's.
- Phase 4 can start beside Story 1 as soon as Phase 2 is finished. The two share only `web-client/` comments (T045).

## Implementation strategy

1. **MVP: Story 1** (T001 to T050). The website on a C# server, with every answer compared. It can be deployed and used without the apps.
2. **Story 2** gives the first app. It includes Phase 4, which all later stories use.
3. **Story 3** adds what Android does differently: the microphone, saving, Back and the screen.
4. **Stories 4 and 5** complete the apps. Story 5 may also come before Story 4, for a package without the video progress.
5. **Phases 10 and 11** first answer whether the studio runs in Apple's web view at all (T124). Until then nothing for only one of the two systems is written.
6. **Story 6** is the first goal there: a Mac app that needs no phone and no Apple account. **Story 7** follows with what a phone does differently.
7. **Story 8** can come before the Apple apps. First T148 to T158: the section is finished and proven absent from the apps, and nothing is public yet. **Phase 17** is the smallest next step and stands alone: no app builds on GitHub, nothing on a push. **Phase 18** then moves the downloads to the owner's server (T168 to T176), publishes Windows and Android (T177 to T180), and the Mac follows (T181).
8. After every phase: run its tests, tell the user what was checked and what only they can check, and commit. Pushing, installing and deploying need their word.
