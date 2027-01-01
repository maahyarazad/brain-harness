# Feature Specification: Sync Audio Visual — audio analysis driving the fluid simulation and the dunes

**Feature Branch**: `006-sync-audio-visual`

**Created**: 2026-12-03

**Revised**: 2026-12-12. The analysis moves into the browser (on the graphics card, with a CPU fallback), and a second visualization, audio-reactive dunes, joins the section. See Clarifications, Session 2026-12-12.

**Status**: Draft

**Input**: User description: "my plan is use the web-client audio and use the FFTW process that sits on the server and manage the process. Original audio (PCM samples, 44.1 kHz or 48 kHz) → Preprocessing (Hann window, segmentation) → FFTW3 (frequency transformation) → Feature extraction (magnitude, power, frequency bands, spectral centroid) → Stored feature dataset (timestamped numerical vectors), then use the processed data like `{ sampleRate: 44100, fftSize: 2048, hopSize: 512, frames: [{ timestamp, spectrum, bass, mid, treble }] }`. A new section should be added to the web-client on top of the Simulation and emergence and named Sync Audio Visual. It only uses the Fluid simulation to reflect back the processed data from the server." The request came with a server task, "Audio ingest → FFTW process", for a Fastify `/fft` WebSocket route. Its requirements, test plan and acceptance criteria are carried into this spec (Story 1, FR-001 to FR-012).

**Revision input (2026-12-12)**: "is it possible to put all the heavy load of fft and converting the audio to client side using glsl?", then: "Option 2: FFT in GLSL. This is possible with WebGL2 and float textures. You'd run a Stockham or Cooley–Tukey FFT as log₂(N) render passes, ping-ponging between two framebuffers, one butterfly stage per pass. […] The middle ground is to compute the FFT on the CPU (AnalyserNode, or an AudioWorklet with a WASM FFT such as KissFFT/PFFFT) and keep all the visual work in GLSL. That means band mapping, smoothing, envelope following, and turning the spectrum into fluid forces/dye. That's where the GPU helps you. - also add dunes sands to Sync Audio Visual using dunes-glsl-architecture.pdf blue print". When asked, the user chose a GLSL FFT with a CPU fallback, chose to keep the server's `/fft` while the studio stops using it, placed the dunes as a second visualization in the section, and asked for the dunes to react to voice only (Clarifications, Session 2026-12-12).

## Summary of the request

The request has three parts that work together:

1. **An audio analysis service on the server.** A visitor's browser streams audio to the server. The server runs it through an FFTW program and streams the frequency spectrum back in real time. It runs one process set per listener and cleans up after each one.
2. **A new catalog section, "Sync Audio Visual"**, shown first in the Visualization Studio, above "Simulation and emergence". It holds one visualization: the existing fluid simulation, driven by the analysed audio (a second one since the revision, part 5).
3. **The processed data as a dataset.** Every analysed moment becomes a timestamped record (spectrum, bass, mid, treble, and the other features). The fluid reads these records, and the visitor can download them in the shape given in the request.

The revision of 2026-12-12 changes where the analysis runs and adds two parts:

4. **The analysis moves into the browser.** The studio stops sending audio to the server. It analyses the microphone itself, with exactly the framing, window and output of `fft.c`. The FFT runs on the graphics card, written in GLSL, when the device allows, and on the CPU otherwise. The server's analysis service (part 1) stays as it is for other clients.
5. **A second visualization, "Audio-reactive dunes"**, in the same section: a flight over sand dunes, drawn on the graphics card as `dunes-glsl-architecture.pdf` describes and moved by the visitor's voice.

## Clarifications

### Session 2026-12-03 (decisions taken during planning, open to change)

No questions were asked. Where the request left a choice open, the decision below was taken and recorded. Each one can be changed without changing the rest of the design.

- Q: Which "web-client audio" is analysed? → A: The visitor's microphone only. (It first also offered an audio file played in the page; after testing, the user asked for voice input only, so the studio no longer offers the file. The audio session code still supports files.) Tab or system audio capture is out of scope.
- Q: The server task leaves open where the Hann window, the magnitude and the smoothing are done. Where? → A: The FFTW program on the server splits the stream into overlapping frames (segmentation), applies the Hann window, transforms, and outputs raw magnitudes. The browser scales those magnitudes so that a full-scale sine reads 1.0, then computes the other features from them: power, bass/mid/treble, spectral centroid, onsets and smoothing.
- Q: Which FFTW program does the server run, and with what FFT size and hop? → A: The user's `fft.c`, kept unchanged at the root of the repository. Its sizes are fixed in the code: FFT size 1024, hop 512 (513 bins, 2052 bytes per spectrum), with a symmetric Hann window and raw magnitudes. It starts with half a window of zeros, so the first spectrum comes after 512 samples. The server's FFT size and hop are constants that must match the program; they are not settings. The request's data example (`"fftSize": 2048`) shows the shape of the data, and the exported data says 1024. It was checked against the server task's C checklist, and no change is required.
- Q: How does the compiled program get onto the server, and how does it change later? → A: Only through its own GitHub Action, which runs when `fft.c` changes (or on demand). It builds and checks the program, compiles it on the server, checks it there, then replaces the live binary. The server deploy never compiles it, never deletes it, and never changes it.
- Q: What should the fluid do when it is quiet (no source, a quiet room, a pause in the music)? → A: Be still and empty: nothing is added, so the ink fades and the motion stops. A noise gate (a setting, default −45 dBFS) decides what counts as quiet, and Auto sensitivity never stretches quiet sound to full strength. This replaces the demonstration pulse for visitors; the pulse remains only for making the catalog picture.
- Q: What should the visualization react to, and what can the visitor set? → A: Voice only, from the microphone: a voice detector on 80 Hz–4 kHz ignores steady noise (fans, hum), hiss and short sounds (claps, taps), and anything that isn't voice counts as quiet. The only setting is the palette; there are no presets (not even an Animated sweep), no Quality choice and no seed.
- Q: Where does the compiled binary live on the server? → A: In its own folder, `/var/www/brain-harness/fft/fft`, next to `server/` and `web-client/`. No other deploy touches it, and the server's `FFT_BIN` setting points to it.
- Q: Where is the "stored feature dataset" kept? → A: In the visitor's browser, for the current session. The visitor can download it as a JSON file in the request's format. Nothing is stored on the server.
- Q: What does "on top of the Simulation and emergence" mean? → A: The new section is listed first in the catalog, above "Simulation and emergence", and its visualization is built on the fluid simulation from that category.

### Session 2026-12-12 (asked during planning; the user's answers)

- Q: The request is headed "FFT in GLSL", but it also quotes the middle ground (the FFT on the CPU, the visual work in GLSL). Which one should be built? → A: **A GLSL FFT with a CPU fallback.** The FFT runs on the graphics card when the device offers WebGL 2 with 32-bit float render targets and a start-up self-test passes. Otherwise the same analysis runs on the CPU. The CPU version is also the reference that the GLSL version is tested against. This replaces FR-016's rule that all analysis is done by the server's FFTW program.
- Q: What happens to the server's `/fft` route, `fft.c` and the Deploy FFT action? → A: **They stay unchanged, and the studio stops using them.** They keep working and keep being tested, for other clients. Removing them would be a separate change.
- Q: How do the dunes join the section? → A: **As a second visualization**, "Audio-reactive dunes", next to the audio-reactive fluid. It uses the same microphone pipeline and is built from `dunes-glsl-architecture.pdf`.
- Q: What moves the dunes? → A: **Voice only, like the fluid**, through the same voice detector. Fans, hum, claps and hiss are ignored, and a quiet room leaves the dunes calm.
- Decisions that follow from these answers (research R19–R30; each can be changed on its own):
  - The browser keeps `fft.c`'s numbers: 44,100 Hz, 1,024-sample frames every 512 samples, a symmetric Hann window and raw magnitudes. So `features.js`, the voice detector's tuning and the dataset format do not change.
  - The fluid's mapping from features to splats stays as it is. Its forces and ink are already drawn by GLSL passes.
  - The dunes get the fluid's single setting (the palette) and its actions.
  - The studio's client code for `/fft` is removed, because nothing uses it any more.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The server turns streamed audio into spectra (Priority: P1)

> **Revised 2026-12-12:** the studio no longer uses this service; it analyses in the browser (Story 7). The endpoint, `fft.c` and its deploy action stay as they are for other clients, and this story's tests keep running.

A client (the studio, or any program) opens a live connection to the server's analysis endpoint and streams audio. Within a fraction of a second it receives a steady stream of frequency spectra, one for each hop of audio. When the client disconnects, crashes or misbehaves, every process the server started for it is gone within a second, and the server keeps serving everyone else.

**Why this priority**: The rest of the feature depends on it. It can be built and fully tested before any interface exists, using the server task's own test plan.

**Independent Test**: Run the server task's test plan: a 1 kHz test tone sent as raw samples and as an encoded file both come back with the strongest bin at the expected position. Every spectrum has the right size. Abrupt disconnects and a killed analysis process leave no processes behind. Ten simultaneous clients get independent spectra, and one more than the limit is refused.

**Acceptance Scenarios**:

1. **Given** the server is running, **When** a client connects, **Then** before any audio is sent it receives one configuration message stating the sample rate, the FFT size, the hop size, the number of bins and the size of one spectrum.
2. **Given** a connection in raw-sample mode, **When** the client streams a 1 kHz sine at the configured sample rate in real time, **Then** every spectrum it receives has exactly the advertised size (2052 bytes), and the strongest bin is the one for 1 kHz (bin 23 at 44.1 kHz).
3. **Given** a connection in encoded mode, **When** the client sends a WebM/Opus recording of the same tone in chunks of about 4 KB, **Then** it receives spectra with the same strongest bin.
4. **Given** a connection is open, **When** the client disappears abruptly, closes normally, or its analysis process dies, **Then** within one second no analysis or decoder process for that connection is left running, and the server stays up.
5. **Given** the connection limit (16 by default) is reached, **When** another client connects, **Then** it is refused with the "try again later" close code, and the existing connections are unaffected.
6. **Given** a client sends audio faster than real time, **When** the analysis cannot keep up, **Then** the server drops audio rather than queueing it. Its memory use stays flat, and it tells the client how much it dropped.
7. **Given** a client asks for an unknown input mode, sends malformed audio, or connects from a website that is not allowed, **When** the server sees it, **Then** the connection is closed with a code that says why, and no process is started.

---

### User Story 2 - Play a track and watch the fluid move with it (Priority: P1)

> **Superseded after testing:** the studio offers the microphone only, and reacts to voice only (Clarifications). This story describes the file source that the audio session still supports but the visualization no longer offers.

A visitor opens the studio and sees a new first section, "Sync Audio Visual". They open its visualization, an audio-reactive fluid. They press "Audio file…" and pick a song from their device. The song plays, and the fluid moves in time with it: the bass pushes big surges of ink, the mid range swirls it, and the treble scatters small sparks. The colors follow the brightness of the sound. The movement lines up with what they hear.

**Why this priority**: It is the headline of the request: the server's processed data, reflected back by the fluid simulation in a new section. It is the most impressive part to show, and it proves the whole pipeline end to end.

**Independent Test**: Open the studio, confirm "Sync Audio Visual" is the first section, open its visualization, and play a music file and a click track (one click every half second). The fluid reacts to the music. Each click's surge appears within the sync tolerance of the sound (SC-003).

**Acceptance Scenarios**:

1. **Given** the studio catalog, **When** it loads, **Then** "Sync Audio Visual" is the first section and the first category filter, above "Simulation and emergence". It contains the audio-reactive fluid card, with a sample picture and a one-sentence summary.
2. **Given** the visualization is open with no audio playing, **When** the visitor looks at it, **Then** the fluid is still and empty, and a line under the picture says to choose a microphone or an audio file to drive it.
3. **Given** the visitor presses "Audio file…" and picks a supported audio file, **When** playback starts, **Then** the visitor hears the track, and within one second the fluid starts reacting to it.
4. **Given** a track is playing, **When** a strong bass note or a kick drum sounds, **Then** a large surge of ink appears. Continuous mid-range sound keeps a swirl going. Bright, high sounds (cymbals, hi-hats) add small sparks. Silence lets the fluid settle.
5. **Given** a track is playing, **When** the sound becomes brighter or darker, **Then** the colors of new ink move along the palette with it.
6. **Given** a track is playing, **When** the visitor presses the studio's Pause, **Then** the music and the fluid both pause. Play resumes both together, still in sync.
7. **Given** the track ends, **When** the last sound has played, **Then** the fluid settles, and the visitor can pick another file or play the same one again.
8. **Given** a track is playing, **When** the visitor presses "Stop", **Then** the music stops, the connection to the server is released, and the fluid settles and empties.
9. **Given** a track is playing, **When** the visitor drags across the picture, **Then** the drag still stirs the fluid as it does in the fluid simulation.
10. **Given** a track is playing, **When** the visitor leaves the visualization or switches to another, **Then** the music stops, and the server's processes for that visitor are released.

---

### User Story 3 - React to the room through the microphone (Priority: P2)

> **Revised 2026-12-12:** nothing is sent to the server, because the browser analyses the sound itself (Story 7). In scenario 5, "nothing is sent" now means nothing is analysed while paused. In scenario 6, Stop releases the microphone and the analysis, and there is nothing on the server to release.

A visitor presses "Microphone", allows access, and claps, talks or plays an instrument. The fluid reacts live, quickly enough to feel connected to the sound.

**Why this priority**: It turns the visualization into something to play with, without needing a file. It reuses everything from Story 2 except playback and the sync delay.

**Independent Test**: With a microphone, press "Microphone", allow access, clap once, and watch for the surge. Speak, whistle, and tap a glass, and watch for different reactions. Deny access and check the message.

**Acceptance Scenarios**:

1. **Given** the visitor presses "Microphone", **When** the browser asks for permission and the visitor allows it, **Then** the fluid starts reacting to the sound in the room, and a line under the picture says the microphone is live.
2. **Given** the microphone is live, **When** the visitor claps, **Then** a surge appears quickly enough to feel immediate (SC-004).
3. **Given** the microphone is live, **When** the visitor speaks, whistles or taps a glass, **Then** the reactions differ visibly: low, middle and high sounds drive different motions and colors.
4. **Given** the visitor denies microphone access, or the page is not on a secure address, **When** they press "Microphone", **Then** a plain message explains why it cannot listen, and an audio file can still be used.
5. **Given** the microphone is live, **When** the visitor presses Pause, **Then** listening stops until they press Play. While paused, nothing is sent to the server.
6. **Given** the microphone is live, **When** the visitor presses "Stop" or leaves the visualization, **Then** the browser's microphone indicator turns off, and the server's processes for that visitor are released.

---

### User Story 4 - Shape how the fluid answers the sound (Priority: P2)

> **Superseded after testing:** the only setting is the palette, and there are no presets (Clarifications). The mapping uses fixed values.

A visitor wants the bass to hit harder, or the treble to sparkle less, or the ink to linger. They use the settings panel, and the change applies at once, while the sound keeps playing. A few presets give quick starting points.

**Why this priority**: Music varies a lot. Without tuning, a quiet acoustic track and a loud electronic one cannot both look good. It needs Story 2 or Story 3.

**Independent Test**: While a track plays, set "Bass push" to its lowest and then its highest value, and compare the surges. Do the same for "Mid swirl" and "Treble sparkle". Switch between presets.

**Acceptance Scenarios**:

1. **Given** the settings panel, **When** the visitor opens it, **Then** it shows Bass push, Mid swirl, Treble sparkle, Sensitivity, Smoothing and Color from, plus the fluid's own settings (Curl, Velocity dissipation, Density dissipation, Splat radius), the palette, Quality and the seed.
2. **Given** a track is playing, **When** the visitor changes any setting, **Then** the change takes effect immediately, without restarting the music or the fluid.
3. **Given** Bass push, Mid swirl or Treble sparkle is set to its lowest value, **When** that part of the sound plays, **Then** it produces no motion. Raising the value makes the motion stronger.
4. **Given** a quiet recording and a loud one, **When** Sensitivity is on Auto, **Then** both produce a similar amount of motion. A fixed Sensitivity level uses the same scale for every recording, so loudness differences show.
5. **Given** higher Smoothing, **When** the sound changes, **Then** the fluid follows more gently and flickers less. Lower Smoothing makes it follow every detail.
6. **Given** the preset menu, **When** the visitor opens it, **Then** it has at least three named presets with clearly different characters (for example Club, Ambient and Voice), and the "Animated sweep" preset every visualization has.
7. **Given** a share link or a saved version of this visualization, **When** it is opened, **Then** the same settings return. The audio is not part of a link or a saved version, so the visitor picks a source again.

---

### User Story 5 - Clear messages when something is missing (Priority: P2)

> **Revised 2026-12-12:** the studio no longer depends on the server. Scenarios 1–3 and 7 (the server is unavailable or busy, the connection is lost, the server skips audio) no longer apply to it. Scenarios 4–6 still apply. Stories 7 and 8 add the graphics-card cases: a lost graphics context, and no WebGL 2 for the dunes.

A visitor opens the visualization when the server is down or busy, on a device without graphics acceleration, or in a browser that cannot capture audio. They see a plain message saying what is wrong and what they can do. The rest of the studio keeps working.

**Why this priority**: Unlike every other visualization, this one needs the server. A silent failure would look like a broken page.

**Independent Test**: Stop the server and press "Audio file…". Fill the server's connection limit and try again. Kill the analysis process during playback. Open the page with graphics acceleration turned off. Each case shows its own message, and other visualizations still open.

**Acceptance Scenarios**:

1. **Given** the analysis server cannot be reached, **When** the visitor starts a source, **Then** a message says the audio analysis server is not available and offers "Try again". The music does not start without the analysis.
2. **Given** the server is at its connection limit, **When** the visitor starts a source, **Then** a message says the server is busy and to try again shortly, with "Try again".
3. **Given** a track is playing, **When** the connection to the server drops, **Then** the music pauses, a message says the connection was lost, and "Try again" reconnects and continues from the same point in the track.
4. **Given** the device cannot run the fluid simulation, **When** the visualization opens, **Then** the same graphics message as the fluid simulation's is shown, and no audio is captured or sent.
5. **Given** the browser cannot capture audio from the page, **When** the visualization opens, **Then** a message says audio sources are not supported in this browser.
6. **Given** a file the browser cannot play, **When** the visitor picks it, **Then** a message says the file could not be played, and nothing is sent to the server.
7. **Given** the server cannot keep up and drops audio, **When** that happens, **Then** a short note says some audio was skipped, and the picture stays in sync with the sound.

---

### User Story 6 - Take the processed data away (Priority: P3)

A visitor (or a developer) wants the analysis itself. After playing a track or listening to the microphone, they press "Download data" and get a JSON file: the sample rate, FFT size and hop size, then one timestamped record per analysed moment with its spectrum, bass, mid and treble values.

**Why this priority**: It completes the "stored feature dataset" stage of the requested pipeline and makes the processed data usable outside the studio. The visual experience does not need it.

**Independent Test**: Play the 1 kHz test tone file, press "Download data", and check the file: its header values match the server's, timestamps go up by one hop at a time, and the 1 kHz energy appears in the mid band.

**Acceptance Scenarios**:

1. **Given** audio has been analysed in this session, **When** the visitor presses "Download data", **Then** a JSON file downloads with `sampleRate`, `fftSize`, `hopSize` and `frames`. Each frame has `timestamp` (seconds from the start of the source), `spectrum`, `bass`, `mid` and `treble`, as in the request's example, plus the other features.
2. **Given** a full track was played without skips, **When** the file is checked, **Then** the timestamps step by exactly hop size ÷ sample rate, and the last timestamp is within one hop of the track's length.
3. **Given** nothing has been analysed yet, **When** the visitor presses "Download data", **Then** a note says there is no data yet, and no file downloads.
4. **Given** a very long session, **When** the stored data reaches its limit (SC-010), **Then** the oldest records are dropped first, and the downloaded file says it starts later than the source.

---

### User Story 7 - The browser analyses the voice itself, on the graphics card (Priority: P1)

*(Added 2026-12-12.)* A visitor opens either Sync Audio Visual visualization and presses Microphone. The analysis happens in their own browser: on the graphics card, as an FFT written in GLSL, when the device allows, and on the CPU otherwise. Nothing is sent to the server. The fluid and the dunes react as before, at least as quickly, and Download data gives the same file.

**Why this priority**: Both visualizations depend on it. It also removes the per-visitor load from the server, which was 1.4 Mbit/s each way per listener.

**Independent Test**: The parity tests compare the browser's analysis, on both engines, with `fft.c`'s own output for the same audio. Then stop the server, open the studio, press Microphone and speak. The fluid moves, the readout names the engine, and the browser's network panel shows no `/fft` connection.

**Acceptance Scenarios**:

1. **Given** the parity fixture (generated audio and `fft.c`'s output for it), **When** the CPU engine and the GLSL engine analyse the same audio, **Then** every bin matches `fft.c`'s within the tolerance of FR-033, and the feature frames computed from them match too.
2. **Given** a device with WebGL 2 and 32-bit float render targets, **When** the visitor starts the microphone, **Then** the readout says the analysis runs on the graphics card (GPU, GLSL). **Given** a device without them, or the address option `?fft=cpu`, **Then** the readout says CPU, and the picture and the data behave the same way.
3. **Given** the microphone is live with the GLSL engine, **When** the graphics context is lost and later restored, **Then** the analysis continues on the CPU with no gap and no repeated frame, and returns to the graphics card after the restore.
4. **Given** the microphone is live, **When** the tab is hidden for 30 s and then shown again, **Then** the downloaded data has no gap for those 30 s, and the picture continues from the present.
5. **Given** the server is stopped, or the site is served as static files, **When** the visitor uses either visualization, **Then** everything works: the microphone, the analysis, the picture and Download data.
6. **Given** the microphone is live, **When** the visitor claps or speaks, **Then** the reaction appears within SC-004's time on either engine.

---

### User Story 8 - Fly over the dunes with your voice (Priority: P2)

> **2026-12-29:** the dust lift and the puff per syllable described here are replaced by Story 7 of `specs/007-kaleidoscope-random/spec.md`.

*(Added 2026-12-12.)* A visitor opens the second card in Sync Audio Visual, "Audio-reactive dunes". Sand dunes stretch to the horizon under a dusk sky, with dust glinting over them, and the view glides slowly forward. The visitor presses Microphone and speaks. The flight speeds up with their voice, and each syllable kicks up a puff of dust that stays aloft while they keep talking. Bright "s" and "t" sounds make glints sparkle, low voices swell the dunes slightly, and the colours shift with how bright the voice is. When the visitor stops, the dust settles and the flight returns to a calm glide.

*(Changed 2026-12-29: `specs/007-kaleidoscope-random/spec.md`, Stories 4 and 5. The landscape is now a dark, steady background: its speed, height, shape and colours never follow the voice. Only the dust does.)*

**Why this priority**: It is the second visualization that the revision asks for, and it needs Story 7's analysis.

**Independent Test**: Open the dunes and check the picture against the blueprint's: sky, dunes, dust hidden behind crests, and glints. Press Microphone, speak, then stay quiet. Record a few seconds and check that the video shows the sky and the vignette.

**Acceptance Scenarios**:

1. **Given** the studio catalog, **When** it loads, **Then** the Sync Audio Visual section shows "Audio-reactive fluid" followed by "Audio-reactive dunes", each with a picture and a summary.
2. **Given** the dunes are open with no source, **When** the visitor watches, **Then** the view glides forward at a calm speed, the dust lies near the surface, and a line invites the visitor to press Microphone.
3. **Given** the microphone is live, **When** the visitor speaks, **Then** the flight speeds up with the voice, each syllable start kicks up dust, the dust rises while they talk, treble sounds make glints sparkle, and the colours move along the palette with the brightness of the voice.
4. **Given** the microphone is live, **When** a fan, hum, claps or hiss are all that can be heard, **Then** the dunes stay calm, as in scenario 2.
5. **Given** the visitor stops speaking, **When** 2 s pass, **Then** the dust has settled, and within 3 s the flight is back to the calm glide.
6. **Given** a recording, a screenshot or the catalog picture, **When** it is made, **Then** it shows the whole picture: the sky gradient, the dunes, the dust and the vignette.
7. **Given** a device without WebGL 2, **When** the dunes open, **Then** a still sky and a plain message say that the dunes need WebGL 2, no audio is captured, and every other visualization still works.
8. **Given** the palette setting, **When** the visitor picks another palette, **Then** the sky, dunes and dust take its colours at once, without restarting the flight or the microphone.

---

### Edge Cases

- A stereo or multichannel source is mixed down to mono before analysis.
- A device that records or plays at 48 kHz, or another rate, is converted to the server's sample rate in the browser. The server does no resampling.
- Very short files (under one FFT size of audio) give no spectrum. The visitor sees "This file is too short to analyse".
- A track that is mostly silence leaves the fluid still and empty. Silence is not an error.
- A quiet room (microphone noise around −55 dBFS) moves nothing. A noisy room's steady noise (a fan, hum) sets the noise floor and moves nothing either; a voice over it still does.
- Clipping or very loud input does not make the fluid flash or white out (the fluid's existing stability limits apply).
- Two tabs in the same browser each open their own connection and count toward the limit separately.
- A visitor who starts a source while the studio is paused (for example with reduced motion) has started motion on purpose, so the visualization starts playing.
- With the browser tab in the background, the music keeps playing. When the visitor returns, the fluid continues from the current point in the music, not from where it stopped.
- The server's idle limit closes a connection that has sent no audio for a minute (for example after a long pause). Pressing Play reconnects without a message.
- Changing the speed control (0.25× to 16×) changes the fluid's motion speed, not the music's speed.
- If the program has not been installed on the server yet, or `FFT_BIN` points to nothing, the server still starts and logs a warning. Each `/fft` connection then closes with "analysis stopped" (1011), and the studio shows that the audio analysis server is not available.
- While the program's action replaces the binary, open connections keep the old program until they close, and new connections use the new one. Nobody is disconnected.
- *(2026-12-12)* A device that has WebGL 2 but no 32-bit float render targets, or whose graphics card fails the start-up self-test, analyses on the CPU. The readout says so.
- *(2026-12-12)* A device with only WebGL 1 runs the fluid with the CPU engine. The dunes show their WebGL 2 message.
- *(2026-12-12)* A lost graphics context moves the analysis to the CPU until the context is restored. After the restore, the dunes and the fluid redraw from an empty state, as the fluid already does.
- *(2026-12-12)* While the tab is hidden, the animation stops but the analysis continues on the CPU, so the dataset stays complete.

## Requirements *(mandatory)*

### Functional Requirements

**Server: the analysis service (from the server task)**

- **FR-001**: The server MUST offer a live, two-way analysis connection at `/fft` that accepts audio from the client and returns one spectrum per hop of audio, in real time.
- **FR-002**: The connection MUST support two input modes selected when connecting: raw mono 32-bit float samples at the server's sample rate (the default), and encoded audio (container/codec bytes such as WebM/Opus or MP3), which the server decodes to the same raw form.
- **FR-003**: On connection the server MUST first send one configuration message with the sample rate, FFT size, hop size, number of bins and the size of one spectrum message. Binary messages MUST always be spectra, and text messages MUST always be control messages.
- **FR-004**: Every spectrum message MUST be exactly one spectrum (number of bins × 4 bytes, 32-bit float, little-endian). Output that arrives in arbitrary pieces is re-framed.
- **FR-005**: The FFTW program is the user's `fft.c` at the root of the repository, used unchanged. It splits the stream into 1024-sample frames that start 512 samples apart (the first one is half zeros), applies a symmetric Hann window, transforms with FFTW, and outputs the raw magnitude of each of the 513 bins. A full-scale sine at a bin's centre reads (1024 − 1) / 4 = 255.75 at that bin.
- **FR-006**: The FFTW program MUST handle partial reads, write nothing but spectra to its output, make each spectrum available immediately rather than in batches, and exit cleanly at end of input. The user's `fft.c` already does all four. Checks for them run before any build of it is installed.
- **FR-007**: The server's FFT size (1024) and hop (512) MUST equal the program's constants. They are fixed, not settings, and a check fails if they differ from the program's output. The sample rate, connection limit, idle limit and program path MUST be server settings, with the defaults 44,100 Hz, 16 connections, 60 seconds and `/var/www/brain-harness/fft/fft` on the server.
- **FR-008**: Each connection MUST get its own analysis process, plus a decoder process in encoded mode. All of them MUST be ended when the connection closes, errors or goes idle, or when either process exits, with no process left behind and no double cleanup.
- **FR-009**: The server MUST favor low latency over completeness. When the analysis cannot accept more input, it drops the incoming audio rather than queueing it. When a client cannot receive spectra fast enough (more than about 256 KB waiting, about 0.7 s of spectra), it skips spectra. Each drop or skip is reported to the client with a control message saying how much was dropped.
- **FR-010**: A broken pipe or a failed process MUST never crash the server or affect other connections.
- **FR-011**: The server MUST refuse a connection beyond the limit with close code 1013, an unknown input mode with 1008, raw audio whose length is not a whole number of samples with 1007, and a browser connection from a website other than this site or the allowed origins with 1008. It MUST limit the size of a single incoming message.
- **FR-012**: The compiled FFTW program MUST be built and installed on the server only by its own GitHub Action. That action runs when `fft.c` or the action itself changes on `main`, and on demand. It checks the build before it uploads anything, compiles on the server, checks the new binary there, and only then replaces `/var/www/brain-harness/fft/fft`. A failed check leaves the old binary in place. The server deploy MUST NOT compile, replace or delete the program. It MUST install the decoder (ffmpeg) and point `FFT_BIN` at the program. The public site MUST forward the live connection to the server.

**Studio: the Sync Audio Visual section**

- **FR-013**: The catalog MUST gain a section named "Sync Audio Visual", listed first among sections and category filters, above "Simulation and emergence". *(Replaced on 2027-01-01 by FR-012 and FR-018 of `specs/010-studio-library-wiki/spec.md`: the section is the Studio itself.)*
- **FR-014**: The section MUST contain an audio-reactive fluid (and, since 2026-12-12, the audio-reactive dunes, FR-039), built on the existing fluid simulation (same solver, same stability limits, same graphics requirements and fallback message). It MUST appear in search and get a catalog picture, a summary, a link preview and its own address, like every other visualization.
- **FR-015**: The visitor MUST be able to start and stop the microphone. It is the only source the visualization offers.
- **FR-016** *(revised 2026-12-12)*: All audio analysis for the studio MUST run in the visitor's browser (FR-031 to FR-038). The page MUST NOT send audio to the server. *(Was: all analysis by the server's FFTW program, with no analysis in the page.)*
- **FR-017** *(revised 2026-12-12)*: The page MUST mix the source down to mono, convert it to the analysis rate (44,100 Hz, the rate `fft.c` uses), and analyse it in real time. *(Was: send it to the server.)* Microphone capture MUST turn off the browser's echo cancellation, noise suppression and automatic gain, which distort music.
- **FR-018**: From each spectrum, after scaling the raw magnitudes so a full-scale sine reads 1.0 (× 4 / 1023, and × 2 / 1023 for the first and last bin), the page MUST compute: total power; bass (20–250 Hz), mid (250–4,000 Hz) and treble (4,000–16,000 Hz) levels from 0 to 1; a 32-band spectrum from 0 to 1 on a logarithmic frequency scale; the spectral centroid in Hz; and a bass onset flag.
- **FR-019**: Each feature record MUST carry a timestamp: the spectrum's index × hop ÷ sample rate, in seconds from the start of the source, corrected for any audio dropped before analysis. (Since 2026-12-12, only the page itself can drop audio, and only when the analysis falls more than 2 s behind.) Because the program starts with half a window of zeros, this is the centre of the record's analysis window, and the first record's timestamp is 0, as in the request's example.
- **FR-020**: For a played file, the sound the visitor hears MUST be delayed just enough that each feature record reaches the fluid when its audio is heard (SC-003). The delay MUST increase automatically if records arrive late. For the microphone, each record MUST reach the fluid as soon as it arrives.
- **FR-021**: The fluid MUST respond to voice only. A frame counts as voice when the 80 Hz–4 kHz level is over −45 dBFS and at least 9 dB above an adaptive noise floor, most of the energy is in that range, and the spectrum is not flat; voice starts after about 46 ms of such frames and ends about 170 ms after they stop. Everything else counts as quiet. While there is voice, the fluid MUST respond to the features as follows, with syllable starts (voice onsets) making the surges. Bass onsets and bass level make large surges. The mid level keeps a moving swirl. The treble level adds small sparks. The centroid chooses the palette position of new ink. Power scales the amount of ink. Silence adds nothing. Pointer stirring keeps working. *(Since 2026-12-31 a visualization can lower the −45 dBFS for itself; only Kaleidoscope custom does: FR-026 of `specs/007-kaleidoscope-random/spec.md`. The fluid and the dunes are unchanged.)* *(Replaced on 2026-12-31 by FR-001 of `specs/009-sound-kaleidoscope-downloads/spec.md`: sounds and music count, not only a voice; what the fluid does with the levels stays.)*
- **FR-022**: The visualization MUST offer the palette as its only setting, and no presets (no Animated sweep, no Quality choice, no seed). Every other value is fixed.
- **FR-023**: With no active source, and whenever there is no voice (FR-021), nothing MUST be added to the fluid, so it settles and empties within a few seconds. A line under the picture MUST invite the visitor to choose a source when none is active. Auto sensitivity MUST NOT stretch sound under the gate, or within 15 dB of it, to full strength. A demonstration pulse (generated, seed-determined features through the same mapping) MAY be used only to make the catalog picture.
- **FR-024**: The studio's Pause and Play MUST pause and resume the active source with the fluid: a file's playback, or the microphone's sending. Pausing because the tab is hidden MUST NOT pause a playing file. Starting a source while paused MUST start playback.
- **FR-025**: While a source is active, the readout under the picture MUST show the source, the measured delay between sound and picture, and the current bass, mid and treble levels. *(2026-12-12: and which engine analyses the sound, FR-037.)*
- **FR-026** *(revised 2026-12-12)*: Leaving the visualization, stopping the source, or an error MUST stop playback, stop the microphone (the browser's indicator turns off), and release the analysis, including its graphics resources. *(Was: close the connection to the server.)*
- **FR-027**: Every failure in Story 5 MUST produce its own plain-language message, and a "Try again" action where retrying can help. No failure may leave a frozen or blank picture without explanation, or break any other visualization. *(Revised 2026-12-12: the server failures of Story 5 no longer apply to the studio. The graphics-card cases of Stories 7 and 8 do.)*
- **FR-028**: The session's feature records MUST be kept in the browser, up to the limit in SC-010, oldest dropped first, and "Download data" MUST export them as a JSON file in the format of Story 6.
- **FR-029**: Share links, saved versions and exports of settings MUST work like every other visualization's and MUST NOT contain audio or feature data.
- **FR-030** *(revised 2026-12-12)*: The whole studio MUST work when the server is unavailable, both Sync Audio Visual visualizations included. Existing visualizations, share links, saved versions and tests MUST be unaffected. *(Was: the rest of the studio, while the audio-reactive fluid needed the server.)*

**Browser analysis (added 2026-12-12)**

- **FR-031**: The studio MUST analyse the microphone in the browser with `fft.c`'s exact definitions: 44,100 Hz, frames of 1,024 samples every 512 samples (the first frame is half zeros), a symmetric Hann window, and the raw magnitudes of the 513 bins. Feature extraction (FR-018), timestamps (FR-019), voice detection (FR-021) and the dataset format (FR-028) MUST stay as they are.
- **FR-032**: The analysis MUST run on the graphics card, as an FFT written in GLSL, when three conditions hold: the visualization's graphics context is WebGL 2, it can render to 32-bit float textures, and a self-test passes when listening starts. Otherwise it MUST run on the CPU. Whichever engine runs, the visitor MUST see the same picture and get the same data.
- **FR-033**: On the parity fixture (generated audio and `fft.c`'s output for it), both engines MUST match `fft.c` for every bin within 0.001 + 0.0001 × the value, on the raw scale where a full-scale sine reads 255.75. Feature frames computed from either engine's spectra MUST match those computed from `fft.c`'s: levels within 0.001, centroid within 1 Hz, and identical onset and voice flags.
- **FR-034**: Spectra MUST reach the feature extraction in frame order, each exactly once, whichever engine produced it. If the graphics context is lost, analysis MUST continue on the CPU with no gap: frames in flight on the graphics card are analysed again on the CPU. Analysis MUST return to the graphics card after the context is restored and the self-test passes again.
- **FR-035**: Frames that the graphics card has not taken within 100 ms (a hidden tab, a stalled frame) MUST be analysed on the CPU, so the dataset has no gaps while the visualization is not being drawn.
- **FR-036**: The studio MUST NOT connect to `/fft`. The server endpoint, `fft.c` and its deploy action MUST stay unchanged for other clients (Story 1).
- **FR-037**: The readout MUST show which engine is analysing: GPU (GLSL), or CPU with the reason (no WebGL 2 float targets, self-test failed, graphics context lost, or forced). It MUST also show how many frames each engine analysed. The address option `?fft=cpu` MUST force the CPU engine, for comparison and support.
- **FR-038**: The downloaded dataset MUST say which engine produced it: `engine` is `"gpu-glsl"`, `"cpu"` or `"mixed"`.

**Studio: the audio-reactive dunes (added 2026-12-12)**

- **FR-039**: The Sync Audio Visual section MUST gain a second visualization, "Audio-reactive dunes", listed after the audio-reactive fluid. Like every visualization, it MUST have a catalog picture, a summary, a link preview, its own address, and an entry in search.
- **FR-040**: The dunes MUST be drawn as `dunes-glsl-architecture.pdf` describes:
  - a height field of four sine waves, drawn with the voxel-space technique in three passes into small textures: screen rows per column and depth step, their running minimum (the horizon), and the surface found by a binary search on the horizon;
  - 26,000–110,000 particles that never leave the graphics card, moved by transform feedback and drawn as point sprites that hide behind nearer dunes;
  - about 200 floating motes simulated on the CPU;
  - a composite pass that blurs the terrain and slides it under the particles.

  Every number MUST come from one configuration that also generates the GLSL constants.
- **FR-041**: The sky gradient and the vignette (CSS layers in the blueprint) MUST be drawn on the canvas, because the studio's canvas is opaque and recordings, screenshots and the catalog picture capture only the canvas. The layers MUST combine as in the blueprint: the terrain under the particles, and both over the sky.
- **FR-042**: The dunes MUST respond to voice only, through the same detector as the fluid (FR-021). While there is voice *(Replaced on 2026-12-31 by FR-001 of `specs/009-sound-kaleidoscope-downloads/spec.md`: sounds and music count, not only a voice; what the dunes do with the levels stays.)*:
  - the flight speeds up with the voice level;
  - syllable starts kick up dust, and the mid range keeps it aloft;
  - treble makes glints sparkle;
  - bass swells the dunes slightly;
  - the voice's 32-band spectrum, smoothed on the graphics card, brightens the dust across the width (low bands on the left, high on the right);
  - the brightness of the voice moves the colours along the palette.

  With no voice or no source, the flight MUST glide at a calm speed, the dust MUST settle within 2 s, and nothing else may react.

  *(2026-12-29: FR-011 to FR-013 of `specs/007-kaleidoscope-random/spec.md` replace the flight speed, the swell and the colour shift above. Bass now helps raise the dust.)*
- **FR-043**: The dunes MUST offer the palette as their only setting (default "Dusk", the blueprint's colours) and the same actions as the fluid: Microphone, Stop and Download data. There are no presets, no Animated sweep, no Quality choice and no seed. Particle and mote counts follow the canvas area, as in the blueprint. *(2026-12-29: four dark palettes only, FR-014 of `specs/007-kaleidoscope-random/spec.md`; "Dusk" is darker than the blueprint's.)* *(2026-12-29: how the dust follows the voice is now FR-016 to FR-018 of `specs/007-kaleidoscope-random/spec.md`: each range of sound moves its own grains, with no common lift and no puff per syllable.)*
- **FR-044**: The dunes MUST need nothing beyond WebGL 2. Without it, a still sky and a plain message MUST be shown, no audio may be captured, and the rest of the studio MUST work. Wave phases MUST be reduced on the CPU in double precision, so the picture stays exact after hours of flight.
- **FR-045**: The dunes MUST be reproducible for a given seed and input. They MUST NOT use `Math.random`: particles take their random numbers from a hash of the particle index, the step and the seed, and the motes take theirs from the studio's seeded generator. After a lost graphics context is restored, the dunes MUST resume drawing.

### Key Entities

- **Analysis configuration**: the sample rate, FFT size, hop size, bin count and spectrum message size. The server announces it when a connection opens. It fixes how bins map to frequencies and how frames map to time.
- **Spectrum frame**: one FFT result, the raw magnitude of each of the 513 bins for one analysis window. It is identified by its position in the stream.
- **Feature frame**: what the page derives from one spectrum frame: timestamp, 32-band spectrum, bass, mid, treble, power, centroid and onset. One row of the stored dataset.
- **Feature dataset**: the session's feature frames in time order with the analysis configuration, the source's name and kind, and where it starts. It is the downloadable JSON.
- **Audio session**: one active source with its connection, its stream clock and its sync delay, from "start" to "stop".
- **Listener connection (server)**: one client's live connection with its processes, its drop counters and its idle timer.
- **Analysis window** *(2026-12-12)*: 1,024 samples at 44,100 Hz, starting every 512 samples and identified by its index. The first window is half zeros. One window gives one spectrum frame.
- **Analysis engine** *(2026-12-12)*: what turns analysis windows into spectrum frames in the browser: the GLSL FFT on the graphics card, or the CPU FFT. Both produce `fft.c`'s output.
- **Dunes drive** *(2026-12-12)*: what the voice does to the dunes in one step: flight speed, dust lift, dust burst, glint sparkle, dune swell, palette shift, and the 32-band spectrum that the graphics card smooths.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a 1 kHz test tone at 44.1 kHz, both input modes return spectra whose strongest bin is 23, and 100% of spectrum messages are 2052 bytes (the advertised size).
- **SC-002**: After any of these, no analysis or decoder process for the connection remains 1 second later: a normal close, an abrupt client kill, the analysis process being killed, or the server's idle limit. The server process survives all of them.
- **SC-003**: For a played file, after the first 2 seconds of playback, each audible click of a click track produces its surge within 50 ms of the click being heard (the median over 20 clicks), on a connection with up to 150 ms round trip. *(2026-12-12: no network is involved any more.)*
- **SC-004** *(revised 2026-12-12)*: With the microphone, the time from a sound reaching the page to the picture reacting is under 100 ms (95th percentile) with either engine, with no network involved. The GLSL engine adds at most two display frames over the CPU engine. *(Was: under 200 ms on a connection with up to 100 ms round trip.)*
- **SC-005**: The server's memory stays within 10% of its starting level while a client sends audio 10 times faster than real time for 60 seconds.
- **SC-006**: Ten simultaneous listeners each get correct, independent spectra, and connection 17 (with the default limit) is refused with close code 1013.
- **SC-007**: The fluid keeps its usual frame rate while reacting to music: at Auto quality, at least 50 frames per second on the reference laptop, and at least 30 at Low on the reference phone, as for the fluid simulation in feature 005. *(2026-12-12: with the analysis running on the graphics card.)*
- **SC-008**: In a first-try test with five people, each finds the new section and gets the fluid moving to a song in under 60 seconds without help.
- **SC-009**: Every failure case in Story 5 shows its own message within 3 seconds, and every other visualization still opens afterwards. *(2026-12-12: the server cases no longer apply to the studio; the WebGL 2 message of Story 8 is included.)*
- **SC-010**: The page keeps at least the last 20 minutes of feature records. Memory for the stored dataset stays under 20 MB.
- **SC-011**: All existing automated tests keep passing, and each new piece (server route, FFTW program, feature computations, timing, mapping, module) has its own automated tests. *(2026-12-12: and each new piece of the browser analysis and of the dunes.)*
- **SC-012** *(2026-12-12)*: On the parity fixture, both engines meet FR-033 on every frame and every bin, in the automated tests: the CPU engine in the jsdom suite, and the GLSL engine in the GPU suite, which uses software rendering in CI.
- **SC-013** *(2026-12-12)*: While listening on the reference laptop, the GLSL engine adds at most 0.3 ms of graphics-card time per display frame. With either engine, the analysis takes at most 0.5 ms of main-thread time per display frame.
- **SC-014** *(2026-12-12)*: While listening, the dunes run at 50 frames per second or more on the reference laptop at the studio's default canvas size, and at 30 or more on the reference phone.
- **SC-015** *(2026-12-12)*: A syllable's dust burst appears under 100 ms after the sound (95th percentile, measured as for SC-004). After the voice stops, the dust settles within 2 s and the flight is back to the calm speed within 3 s.
- **SC-016** *(2026-12-12)*: With the server stopped, both Sync Audio Visual visualizations work fully (microphone, analysis, picture, Download data), and no request goes to `/fft`.

## Assumptions

- The server is the existing Fastify server that already serves the site. The analysis route is added to it, on the same origin, so the browser needs no new address or CORS setup.
- The server host (Ubuntu on EC2) can install FFTW and ffmpeg from the system packages and compile a small C program. The program's own GitHub Action builds it on the host, so it matches the host's processor. It must be compiled in the compiler's default GNU mode (not strict `-std=c11`), because `fft.c` uses `M_PI`.
- Visitors use a current browser with Web Audio and audio worklets: current Chrome, Edge, Firefox and Safari on desktop and mobile. The microphone needs the secure (https) address.
- Streaming raw samples uses about 1.4 Mbit/s up and about 1.4 Mbit/s down per listener (2052-byte spectra, 86 per second). That is acceptable for a demonstration site with a 16-listener limit. *(Since 2026-12-12 this applies only to other clients of `/fft`; the studio sends nothing.)*
- Authentication and TLS on the WebSocket itself are out of scope, as in the server task. TLS comes from the site's existing https front end.
- The audio file stays in the visitor's browser. Only the decoded samples are streamed, and the server keeps no audio and no features.
- Encoded mode is provided for other clients and for testing. The studio always sends raw samples, because its own decoding has the lowest delay and it already holds the audio as samples.
- *(2026-12-12)* Most current desktop browsers and recent phones offer WebGL 2 with 32-bit float render targets (`EXT_color_buffer_float`). The rest analyse on the CPU, which costs well under 1% of one core.
- *(2026-12-12)* The CI's software renderer (headless Chromium with SwiftShader) offers WebGL 2, 32-bit float render targets and transform feedback, so the GLSL tests run there. The GPU suite's probe test records this, and the GLSL tests fail rather than skip if it stops being true.
- *(2026-12-12)* `dunes-glsl-architecture.pdf`, at the repository root, is the user's own blueprint. Its source code is not in this repository, so the dunes are written from the document. Values the document does not give (wave directions and lengths, light direction, camera height, field of view, exact colours) start from reasonable values and are tuned by eye against its figures.

## Out of Scope

- Tab or system audio capture, line-in device selection, and multiple simultaneous sources.
- Recording a video with the audio included (the existing video recording records the picture only).
- Storing audio or feature datasets on the server, or sharing them by link.
- Server-side resampling in raw-sample mode.
- Beat-tracking beyond simple bass onsets (tempo, bars, key detection).
- Audio-driven versions of visualizations other than the fluid simulation and, since 2026-12-12, the dunes.
- *(2026-12-12)* WebGPU compute shaders. Moving the fluid's mapping from features to splats into GLSL (research R27). Steering the dunes with the pointer. Removing the server's `/fft`, which would be a separate change if wanted.
