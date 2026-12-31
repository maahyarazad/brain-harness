# Quickstart & Validation: Sync Audio Visual

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

How to run the feature and prove it works. Details live in [contracts/](./contracts/) and are not repeated here.

**Revised 2026-12-12**: the studio analyses in the browser (the GLSL engine, or the CPU engine), and Sync Audio Visual has a second visualization, the audio-reactive dunes. The studio no longer needs the server. The server's `/fft` is kept for other clients, and its checks are in §8.

## Prerequisites

| Need | For | Install (Ubuntu / WSL) |
|---|---|---|
| Node.js 22.9+ | the client, and the server's tests | — |
| Chrome or Edge, plus Firefox and Safari for the browser matrix | the studio | — |
| A microphone and headphones | manual checks | — |
| C compiler and FFTW 3 (single precision) | only for the server's tests and for regenerating the parity fixture | `sudo apt-get install -y build-essential libfftw3-dev` |
| ffmpeg | only for the server's `?format=encoded` tests | `sudo apt-get install -y ffmpeg` |

On macOS: `brew install fftw ffmpeg`.

## Build and run

```bash
cd web-client
npm install
npm run dev                   # http://localhost:5173: the studio, Sync Audio Visual included, with no server
```

The server is optional for the studio. For the rest of the site, or to try `/fft`:

```bash
cd server && npm install && npm run build:fft && npm run dev     # http://127.0.0.1:3000; ws://127.0.0.1:3000/fft
```

## 1. Automated tests

```bash
cd web-client && npm test            # jsdom: framer, fftCpu (fixture parity), analyser, audioSession, audioController,
                                     # levels, features, featureStore, syncClock, both visualizations' mapping/instance
                                     # tests, the dunes' camera/config/motes/reference, contracts, 26 cards
cd web-client && npm run test:gpu    # SwiftShader: audioAnalysis (GLSL engine = CPU engine), audioDunes, audioFluid,
                                     # toolkit (WebGL 2 additions), probe (records webgl2 / floatTarget / TF)
cd server && npm test                # unchanged, plus native/fftFixture.test.js (skips without ../fft)
cd server && REQUIRE_NATIVE=1 npm test   # as CI runs it: the native tests, the fixture check included, must run
```

Expected: everything passes, with no skips in `REQUIRE_NATIVE=1` mode. In the GPU suite, the probe test fails, rather than the GLSL tests skipping, if SwiftShader stops offering WebGL 2 or float render targets.

## 2. The parity fixture (R24)

It is already committed (`web-client/src/__tests__/fixtures/fftc-parity.f32` and `.json`). To check it against your local `fft`, or to regenerate it after an intended change to `fft.c`:

```bash
cd server && npm run build:fft
node --test test/native/fftFixture.test.js                  # must pass: fft.c(paritySignal) ≈ the committed file
node test/manual/makeFftFixture.js                          # regenerate (only when fft.c changed on purpose)
cd ../web-client && npx vitest run src/__tests__/studio/audio/fftCpu.test.js   # CPU engine vs the new fixture
```

Commit both fixture files with the `fft.c` change.

## 3. Studio walkthrough: Audio-reactive fluid (Stories 3, 6, 7)

Open http://localhost:5173 with headphones on and the server **stopped**.

| # | Do | Expect |
|---|---|---|
| 1 | Load the catalog | **Sync Audio Visual** is the first chip and the first section, with "Audio-reactive fluid" then "Audio-reactive dunes", each with its picture. The fluid's summary does not mention the server. |
| 2 | Open the fluid | Still and empty. The Microphone panel says `off — press Microphone and play or say something`. The Analysis panel says `not started`. |
| 3 | **Microphone** → Allow → speak | The fluid moves with your voice, as before this revision. The Analysis panel shows `GPU (GLSL)` on a WebGL 2 device with float targets. `analysed` and `onGpu` grow by about 86 per second, and `inFlight` stays at 0–2. |
| 4 | Look at DevTools → Network → WS | No `/fft` connection (SC-016) |
| 5 | Stay quiet for 5 s; then clap; then run a fan | Still and empty while it is quiet. The clap moves it. The fan moves it at first, and no longer after at most 15 s |
| 6 | Pause, wait, Play | Listening stops and resumes, and the levels follow |
| 7 | **Download data** | A JSON file in the format of [feature-dataset.md](./contracts/feature-dataset.md), with `"engine": "gpu-glsl"` |
| 8 | **Stop**, then leave the visualization | The microphone indicator turns off. Reopening the fluid starts cleanly. |

## 4. Studio walkthrough: Audio-reactive dunes (Story 8)

| # | Do | Expect |
|---|---|---|
| 1 | Open "Audio-reactive dunes" | Dunes under a dusk sky with glinting dust, gliding slowly forward. Dust disappears behind nearer crests. The line under the picture invites you to press Microphone. |
| 2 | Compare with the blueprint's Figure 4 (`dunes-glsl-architecture.pdf`, page 5) | The same composition: sky gradient, blurred dunes, dust over them, darker corners. Tune the starting values in `config.js` until it matches. |
| 3 | **Microphone** → Allow → talk steadily | The flight speeds up, each syllable kicks up a puff of dust, and the dust stays aloft while you talk. "S" and "t" sounds make glints sparkle, and a low voice swells the dunes slightly. A brighter voice shifts the colours. |
| 4 | Stop talking | The dust settles within 2 s, and the flight is back to the calm glide within 3 s (SC-015) |
| 5 | A fan or a hiss that goes on; then music | The dunes are calm again after at most 15 s; music moves the dust to its end |
| 6 | Change the palette while talking | The colours change at once. The flight and the microphone continue. |
| 7 | Record video for 5 s, and save a PNG | Both show the sky, the dunes, the dust and the vignette (FR-041) |
| 8 | Open `…/studio/audio-dunes?gpu=off` | A still sky and the WebGL 2 message. No action buttons. |
| 9 | Resize the window, and go full screen | It redraws at the new size with no errors. The dust respawns evenly. |
| 10 | **Download data** | The same format as for the fluid |

## 5. Engines and fallbacks (Story 7)

| Do | Expect |
|---|---|
| Open `…/studio/audio-fluid?fft=cpu`, then Microphone | Analysis says `CPU (?fft=cpu)`, with `onGpu` at 0. The fluid moves as in §3. The download says `"engine": "cpu"`. |
| With the GLSL engine running, in the console: `const e = $0.getContext("webgl2").getExtension("WEBGL_lose_context"); e.loseContext();` (with `$0` the canvas), then `e.restoreContext()` after 2 s | Analysis shows `CPU (graphics context lost)` at once, and `GPU (GLSL)` again after the restore. The fluid recovers as in feature 005. Download data has no gap in timestamps (consecutive frames differ by exactly 11.61 ms), and says `"engine": "mixed"`. |
| Switch to another tab for 30 s while talking, then come back | The picture continues from the present. Download data shows no gap for those 30 s, and `onCpu` grew while the tab was hidden. |
| Development only: in the console, `__VIZ_GL_VERSION__ = 1`, then reopen the fluid and press Microphone | Analysis says `CPU (no WebGL 2)`, and the fluid works. The dunes show their WebGL 2 message. |
| Stop the server; open three other visualizations and both Sync Audio Visual ones | All work (FR-030) |

## 6. Measurements (record in [measurements.md](./measurements.md))

1. **Microphone latency (SC-004)**:
   - Play a click track (`ffmpeg -f lavfi -i "aevalsrc='if(lt(mod(t,0.5),0.005),1,0)':s=44100:d=20" click.wav`) through the fake capture device (§7), or from a speaker next to the microphone.
   - Record the screen and the sound at 60 fps, and measure from each click to its first visible reaction, over 20 clicks.
   - Do it once with the default engine and once with `?fft=cpu`.
   - Pass: p95 under 100 ms on each, and GLSL no more than 2 frames (33 ms) slower than CPU. The Microphone panel's `latencyMs` should be close to the measured value minus the display delay.
2. **GPU and main-thread cost (SC-013)**: take a DevTools Performance profile of 10 s of talking.
   - Main thread: the time in the batch handler plus `analyser.pump()`, per frame. It must be at most 0.5 ms.
   - GPU: compare the GPU track with and without the microphone running, at the same picture. The difference must be at most 0.3 ms per frame. Optionally use `EXT_disjoint_timer_query_webgl2` around the dispatch in a debug build.
3. **Dunes frame rate (SC-014)**: `/studio/__bench` or DevTools frame stats while talking. At least 50 fps on the reference laptop at the default canvas size, and at least 30 fps on the reference phone.
4. **Dunes response (SC-015)**: the click-track recording of item 1 on the dunes, and the settle times of §4 rows 4–5.
5. **Parity (SC-012)**: the test output of `fftCpu.test.js` and `audioAnalysis.gpu.test.js`, with the largest deviation per bin and per feature.

## 7. Optional: microphone run without hands (Chromium)

```bash
google-chrome --user-data-dir="$(mktemp -d)" \
  --use-fake-ui-for-media-stream --use-fake-device-for-media-stream \
  --use-file-for-fake-audio-capture="$PWD/voice.wav" \
  http://localhost:5173/studio/audio-dunes
```

Press **Microphone**. The file arrives as microphone input, with no permission prompt. Use speech or music: a steady noise becomes background. For latency, use a recording with short spoken syllables ("ta ta ta") rather than clicks, because a sound counts from its third frame on (35 ms), and a click is shorter.

## 8. The server's `/fft` (kept for other clients; unchanged)

The 2026-12-03 checks still apply to the endpoint. Run them from `server/` with the server running:
1. `ffmpeg -loglevel error -f lavfi -i "sine=frequency=1000:duration=2" -f f32le -ac 1 -ar 44100 - | ../fft | wc -c` gives a multiple of 2052 (352,944 bytes for 2 s).
2. `node test/manual/pcmTone.js`: every binary message is 2052 bytes, and the peak bin is 23.
3. `node test/manual/encodedFile.js /tmp/test.webm` (WebM/Opus made with ffmpeg): the same peak bin.
4. Kill a client with `kill -9`: within about 1 s, `pgrep -a fft` and `pgrep -a ffmpeg` print nothing.
5. `node test/manual/crowd.js 17`: client 17 is closed with 1013.
6. `pkill -9 -x fft` during step 2: the client gets 1011, and the server keeps running.
7. `node test/manual/pcmTone.js --speed 10 --seconds 60`: RSS stays within 10%, and `drop` notices appear.
8. `node test/manual/pcmTone.js --latency`: the median is well under 60 ms locally.

## 9. Deployed site

The web client deploys as before. The studio needs nothing from the server for Sync Audio Visual. On the live site:
- run §3 rows 1–5 and §4 rows 1–4 and 7, on desktop and on a phone;
- check in DevTools that no `/fft` connection is made.

The server's `/fft` stays deployed. To check it: `npx wscat -c "wss://visualization-playground.space/fft?format=pcm"` must give `{"type":"config",...}` as its first message.
