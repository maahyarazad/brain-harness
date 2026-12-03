# Quickstart & Validation: Sync Audio Visual

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

How to run the feature and prove it works. Protocol details are in [contracts/](./contracts/) and not repeated here.

## Prerequisites

| Need | For | Install (Ubuntu / WSL) |
|---|---|---|
| Node.js 22.9+ | server and client (as before) | — |
| C compiler, FFTW 3 (single precision) | the `fft` program | `sudo apt-get install -y build-essential libfftw3-dev` |
| ffmpeg | `?format=encoded`, and generating test audio | `sudo apt-get install -y ffmpeg` |
| Chrome or Edge (Firefox and Safari for the browser matrix) | the studio | — |
| A microphone, headphones, a music file | manual checks | — |

macOS: `brew install fftw ffmpeg`. If the compiler cannot find FFTW, add `-I$(brew --prefix)/include -L$(brew --prefix)/lib` to the build command.

## Build and run

```bash
cd server
npm install
npm run build:fft             # compiles ../fft.c → ../fft (git-ignored); the server's default FFT_BIN in development
npm run dev                   # http://127.0.0.1:3000, WebSocket at ws://127.0.0.1:3000/fft

cd ../web-client
npm install
npm run dev                   # http://localhost:5173 (proxies /fft with ws: true)
```

Settings (`server/.env`, all optional): `SAMPLE_RATE` (44100), `MAX_CONNECTIONS` (16), `IDLE_TIMEOUT_MS` (60000), `FFT_BIN` (`<repo>/fft`), `FFMPEG_BIN`. The FFT size (1024) and hop (512) are fixed by `fft.c` and are not settings. See [data-model.md §1.1](./data-model.md#11-audioconfig-serversrcaudioconfigjs).

## 1. Automated tests

```bash
cd server && npm test                      # protocol tests (fake fft) + native tests (skip if fft/ffmpeg missing)
cd server && REQUIRE_NATIVE=1 npm test     # as CI runs it: native tests must run and pass
cd web-client && npm test                  # features, resampler, syncClock, featureStore, mapping, demo, fftClient, audioSession, contracts
cd web-client && npm run test:gpu          # + audioFluid.gpu.test.js (fluid tests unchanged)
```

Expected: everything passes. Before this feature, the suites had no skips, so any skip in `REQUIRE_NATIVE=1` mode is a failure.

## 2. The server task's test plan, by hand

Run each from `server/` with the server running. These are the server task's steps 1–6. The automated native tests do the same.

1. **The C program alone** (`fft.c` at the repository root; FFT size 1024, hop 512):
   ```bash
   ffmpeg -loglevel error -f lavfi -i "sine=frequency=1000:duration=2" -f f32le -ac 1 -ar 44100 - | ../fft | wc -c
   ```
   The result is a multiple of **2052** (172 frames = 352,944 bytes for 2 s).
2. **PCM mode end to end**: `node test/manual/pcmTone.js` streams a 1 kHz sine in real time to `ws://127.0.0.1:3000/fft?format=pcm`. It prints the `config` message, the size of every binary message (always `frameBytes`) and the peak bin: **23**.
3. **Encoded mode**:
   ```bash
   ffmpeg -loglevel error -f lavfi -i "sine=frequency=1000:duration=5" -c:a libopus -f webm /tmp/test.webm
   node test/manual/encodedFile.js /tmp/test.webm      # ~4 KB chunks → same peak bin
   ```
4. **Cleanup**: start step 2, then `kill -9` the client's node process. Within about 1 s, `pgrep -a fft` and `pgrep -a ffmpeg` print nothing.
5. **Concurrency**: `node test/manual/crowd.js 17` opens 17 clients. Ten or more stream correct spectra, and client 17 is closed with **1013**.
6. **Child death**: during step 2, `pkill -9 -x fft`. The client sees close **1011**, the server keeps running (`curl -fsS http://127.0.0.1:3000/health`), and its log has no unhandled `EPIPE`.
7. **Backpressure**: `node test/manual/pcmTone.js --speed 10 --seconds 60` while watching the server's RSS (`ps -o rss= -p <pid>` every 5 s). RSS stays within 10% of its starting value, and the client prints `drop` notices.
8. **Latency** (record in the PR): `node test/manual/pcmTone.js --latency` sends a click every 500 ms and prints, for each, the time from sending the chunk that completes the click's window to receiving that spectrum. The median should be well under 60 ms locally.

## 3. Studio walkthrough (Stories 2 to 6)

Open http://localhost:5173 with headphones on.

| # | Do | Expect |
|---|---|---|
| 1 | Load the catalog | **Sync Audio Visual** is the first chip and the first section, above "Simulation and emergence", with the "Audio-reactive fluid" card and its picture |
| 2 | Open it | The fluid is still and empty. The readout says `source: none — choose Microphone or Audio file`. |
| 3 | **Audio file…** → pick a music file | It plays. The fluid reacts within 1 s: surges on kicks, a turning swirl with the mid range, sparks with cymbals. The readout shows the sync delay and the levels. |
| 4 | Pause, wait, Play | Music and fluid stop together and resume together |
| 5 | Switch to another tab for 20 s, then come back | The music kept playing. The fluid continues from the current point in the music. |
| 6 | Drag on the picture while it plays | The drag stirs the fluid as in the fluid simulation |
| 7 | Move Bass push, Mid swirl and Treble sparkle to 0 one at a time | Each part of the motion disappears in turn. Nothing restarts. |
| 8 | Try the presets Club, Ambient, Voice and Sparkle | Each looks clearly different |
| 9 | **Download data** | A JSON file with `sampleRate`, `fftSize`, `hopSize` and `frames[{timestamp, spectrum[32], bass, mid, treble, power, centroid, onset}]` ([feature-dataset.md](./contracts/feature-dataset.md)) |
| 10 | **Stop** | The music stops. The server log shows the session closed. `pgrep -a fft` is empty. The fluid settles and empties. |
| 11 | **Microphone** → Allow → clap | A surge right away. The readout's latency is under 200 ms. Speaking, whistling and tapping a glass each look different. Stay quiet for 5 s: the fluid is still and empty (raise the Noise gate if the room is noisy). |
| 12 | Leave the visualization | The browser's microphone indicator turns off. `pgrep -a fft` is empty. |
| 13 | Share link, then open it in a new tab | Same settings. No audio is playing until a source is chosen. |

## 4. Sync measurement (SC-003)

1. Make a click track: `ffmpeg -f lavfi -i "aevalsrc='if(lt(mod(t,0.5),0.005),1,0)':s=44100:d=20" click.wav`.
2. Play it with **Audio file…**, preset Club, Smoothing 0. Record the screen and the system audio with OBS at 60 fps.
3. In the recording, for 20 clicks after the first 2 s, measure the time from each click's waveform onset to the first frame where its surge appears.
4. **Pass**: the median is |offset| ≤ 50 ms. Repeat with the browser's network throttled to add 150 ms of round trip (DevTools → Network → custom profile): it still passes after the first 2 s, and the readout's sync delay has risen once.

## 5. Failure cases (Story 5)

| Do | Expect |
|---|---|
| Stop the server, then **Audio file…** | "The audio analysis server isn't available right now." with **Try again**. The music does not start. |
| Set `MAX_CONNECTIONS=1`, open the visualization in two tabs, start a source in both | The second shows "…busy. Try again in a minute." |
| While a file plays, `pkill -9 -x fft` | The music pauses. "The connection to the audio analysis server was lost." **Try again** resumes from the same point. |
| Open `…/studio/audio-fluid?gpu=off` | The fluid's graphics message. The action buttons are hidden. |
| Pick a `.txt` file renamed `.mp3` | "This file couldn't be played…" Nothing is sent. |
| Deny the microphone | The `mic-denied` message. **Audio file…** still works. |
| With the server stopped, open three other visualizations | All work as before |

## 6. Optional: microphone run without hands (Chromium)

```bash
google-chrome --user-data-dir="$(mktemp -d)" \
  --use-fake-ui-for-media-stream --use-fake-device-for-media-stream \
  --use-file-for-fake-audio-capture="$PWD/click.wav" \
  http://localhost:5173/studio/audio-fluid
```

Press **Microphone**. The click track arrives as microphone input with no permission prompt. The fluid surges twice a second, and the readout's latency is shown.

## 7. Deployed site

First run **Deploy FFT** (Actions → Deploy FFT → Run workflow). It must end green with `176472` printed by the on-instance check, and the `sha256sum` of `fft.c` must match the repository's `sha256sum fft.c`. Then, after the server deploy workflow:

```bash
curl -fsS https://visualization-playground.space/health
npx wscat -c "wss://visualization-playground.space/fft?format=pcm"   # first message: {"type":"config",...}
ssh ubuntu@<host> 'ls -l /var/www/brain-harness/fft/ && sha256sum /var/www/brain-harness/fft/fft.c && ffmpeg -version | head -1'
```

Then go through section 3, steps 1–3 and 10–11, on the live site, on desktop and on a phone.
