# Data Model: C# server, and Windows and Android apps

**Feature**: [spec.md](./spec.md) | **Decisions**: [research.md](./research.md)

Nothing is stored in a database. These are the settings, the running objects and the files.

## 1. Sound settings (`server/media.config.jsonc`)

Read by the server and packed into the apps. The full text of the file is in [sound-library.md](./contracts/sound-library.md). C# type: `MediaSettings` in `audio/`.

| Setting | Default | Rule | Can be set in `server/.env` |
|---|---|---|---|
| `input.sampleRate` | 22050 | 8000 to 192000 | `SAMPLE_RATE` |
| `input.channels`, `input.sampleFormat`, `input.bytesPerSample` | 1, `f32le`, 4 | only these values | no |
| `fft.size` | 512 | a power of two, 64 to 65536 | no |
| `fft.hop` | 256 | half of `fft.size` | no |
| `fft.window`, `fft.magnitude` | `hann`, `raw` | only these values | no |
| `ffmpeg.program` | `ffmpeg` | | `FFMPEG_BIN` |
| `ffmpeg.logLevel`, `inputFlags`, `outputFlags` | `error`, `-fflags nobuffer`, `-flush_packets 1` | | no |
| `limits.maxConnections` | 16 | 1 to 1000 | `MAX_CONNECTIONS` |
| `limits.idleTimeoutMs` | 60000 | 1000 to 86400000 | `IDLE_TIMEOUT_MS` |
| `limits.maxMessageBytes` | 65536 | more than 0 | no |
| `limits.maxBufferedBytes` | 131072 | more than 0 | no |
| `app.androidMicrophoneRate` | 48000 | 8000 to 192000 | no (apps only) |

Derived: `bins = size / 2 + 1` (257), `frameBytes = bins × 4` (1,028), 86.1 spectra a second.

Compared with `media.config.js`: `fft.program`, `limits.killGraceMs` and the environment variable `FFT_BIN` are gone, because no FFT program is started.

## 2. Server settings (`ServerOptions`)

Order: real environment variables, then `server/.env`, then the default. An empty value counts as not set.

| Variable | Default | Rule |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Without it, chat and the Claude tools answer 503. Never logged or shown. |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | |
| `PORT` | 3000 | 0 to 65535 |
| `HOST` | `127.0.0.1` | |
| `CORS_ORIGIN` | empty | list with commas; spaces and trailing slashes removed |
| `WEB_ROOT` | `../web-client/dist` from the server folder | |
| the sound settings above | | an invalid value stops the start with `X must be a whole number from A to B (got "…")` |

The **server folder** is the working folder when it contains `media.config.jsonc`, otherwise the program's own folder.

## 3. Spectrum

| Field | Meaning |
|---|---|
| index | Counted from 0 for a connection or a listening session |
| magnitudes | `bins` float32 values, `sqrt(re² + im²)`, not scaled |
| covers | Samples `index × hop − hop` up to `index × hop + hop`; positions before 0 are zeros |

A spectrum exists for every full hop of samples: `n` samples give `floor(n / hop)` spectra.

## 4. Connection on `/fft` (server)

```text
accepted → checked → running → closing → closed
             │                   ▲
             └── refused ────────┘   (1008, 1013)
```

| Event while running | What happens |
|---|---|
| A sound message | The idle timer starts again; the samples are analysed; spectra are queued |
| The queue holds more than `maxBufferedBytes` | New spectra are skipped and counted; a `drop` notice precedes the next one sent |
| No sound for `idleTimeoutMs` | Close 1000 `idle` |
| A PCM message whose length is not a multiple of 4 | Close 1007 `pcm length` |
| A message above `maxMessageBytes` | Close 1009 |
| FFTW or ffmpeg fails | Close 1011 `analysis stopped` |
| The server stops | Close 1001 `server shutting down` |
| The client closes or vanishes | Everything is released; ffmpeg is ended |

One place counts running connections. It is increased after the checks and decreased exactly once.

## 5. Listening session (app)

The page and the app each hold one side, joined by a session number.

| State on the page | Meaning | Next |
|---|---|---|
| `idle` | Not started | `preparing` |
| `preparing` | The app opens the microphone, perhaps asking for permission | `playing`, `failed` |
| `playing` | Spectra arrive | `paused`, `failed`, `stopped` |
| `paused` | The person pressed Pause, or the app is not visible | `playing`, `stopped` |
| `failed` | With one of the studio's codes: `mic-denied`, `mic-missing`, `busy`, `lost`, `unreachable` | `preparing` (Try again) |
| `stopped` | Finished | none |

The names are those of the website's session, so the controller and the panels work unchanged. The app listens only when **both** are true: the person wants it (started, not paused) and the app is visible.

Counts shown in the panel: hops analysed (sent), spectra received, waiting (analysed, not yet received) and dropped.

## 6. Saved file

| Kind | Example name | Windows | Android 10 and later | Android 7 to 9 | Mac | iPhone and iPad |
|---|---|---|---|---|---|---|
| Picture (`image/png`) | `julia-20261229-181500.png` | Pictures\Visualization Playground | Pictures/Visualization Playground | the same folder, after asking for the storage permission | Pictures/Visualization Playground | Photos |
| Video (`video/mp4`, `video/webm`) | `audio-dunes-20261229-181500.mp4` | Videos\Visualization Playground | Movies/Visualization Playground | the same | Movies/Visualization Playground | Photos |
| Settings or data (`application/json`) | `my-visualizations.vizstudio.json` | Downloads\Visualization Playground | Download/Visualization Playground | the same | Downloads/Visualization Playground | the app's folder in Files |

States: `receiving` → `saved` or `failed`. While it is being received the file has a temporary name (Windows and Mac: `.part`) or is marked as pending (Android 10 and later). On the iPhone a picture or video is first a temporary file of the app, and Photos gets it when it is complete. A failure or a cancel removes it. An existing name gets ` (2)`, ` (3)` and so on.

## 7. Recorded answers (`tests/Server.Tests/Recorded/`)

| File | Content |
|---|---|
| `http.json` | `[{ name, cors?, request: { method, path, headers, body }, response: { status, headers, body } }]`. Headers kept: `content-type`, `cache-control`, `content-range` and `access-control-allow-*` |
| `chat.json` | `[{ name, claudeReplies: [...], request, claudeRequests: [...], response }]`: what the fake Claude answered, and what was sent to it |
| `mcp.json` | The same shape as `http.json`, for `/mcp` |
| `zones.json` | `{ instants: [4 times], zones: { "Asia/Dubai": [4 texts], … } }` |
| `numbers.json` | `[[a, b, "text of a + b"], …]` |
| `fft-512.f32`, `fft-512.json` | Spectra of the test signal (44,100 samples, taken as 22,050 Hz) from `fft.c` with 512 and 256: 172 × 257 values; the JSON holds the size and the SHA-256 of the spectra, of the signal and of `fft.c` |
| `source.json` | The commit and the Node version they were recorded with, and the fixed time used (2026-12-29T17:17:20Z) |

The pages and files behind the recorded answers are in `tests/Server.Tests/Site/`, a very small stand-in for the built website. Text is compared with unified line ends. Nothing with a key is recorded, and the uptime is replaced by 0.

## 8. Release on the instance

| Folder in `/var/www/brain-harness` | Meaning |
|---|---|
| `server.next` | Uploaded, not yet used |
| `server` | Running |
| `server.prev` | The previous one, for going back |
| `web-client` | The website's files (deployed by its own workflow) |
| `fft` | The old FFT program. Left alone, so the old server could still run |

```text
upload → server.next → check → trial on port 3001 → switch → healthy? ─ yes → done
                         │            │                          └─ no → server.prev back, deploy fails
                         └────────────┴── problem: stop, nothing changed
```

## 9. Download (`/downloads/downloads.json` on the server)

A list with one entry for each published file, in the order Windows installer, Windows ZIP, Android, Mac. Written by `app/release.mjs`, never by hand.

| Field | Content |
|---|---|
| `system` | `windows`, `android` or `mac` |
| `kind` | `installer`, `zip`, `apk` or `dmg` |
| `version` | `ApplicationDisplayVersion` when it was made. Systems may have different ones |
| `name` | The file's name, as `app/pack.ps1` gave it |
| `bytes`, `sha256` | Its size, and its SHA-256 as 64 hex digits |

States: package in `app/packages/` → collected in `app/packages/website/`, with the commands to copy it → on the server → in the server's list, and with that on the website. A published file never changes; a new version takes its place in the list, and the old file stays until the owner removes it.
