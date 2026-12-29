# Contract: the `/fft` WebSocket

> **2026-12-30:** the server is written in C# now. What holds is [server-fft.md](../../008-csharp-maui/contracts/server-fft.md); this text describes the Node server it replaced, and the files it names are gone.

**Implements**: spec FR-001 to FR-012 · **Decisions**: research R2, R4–R7 · **Code**: `server/src/routes/fft.js`, `server/src/audio/{config,fftSession,reframer}.js`

> **Changed 2026-12-29.** Every audio setting is now in `server/media.config.js`. The analysis runs at 22,050 Hz with a window of 512 and a hop of 256: 257 values (1,028 bytes) per spectrum, and 1,024-byte client messages. The frequency step (43 Hz) and the rate (86 spectra a second) are the same as at 44,100 / 1024 / 512, so the features keep their meaning; sounds above 11,025 Hz are no longer analysed. Numbers below that differ describe the earlier sizes.
> A backed-up client is now skipped above 131,072 waiting bytes, still about 1.5 s.

> **2026-12-12:** unchanged, and kept for other clients. The studio no longer connects to `/fft`; it analyses in the browser ([audio-analysis.md](./audio-analysis.md); spec FR-016 and FR-036). Every rule and test below still holds for the endpoint.

This is the server task's protocol ("Audio ingest → FFTW process"). It has four additions, each marked **(addition)**: `hopSize`, `format`, `window` and `magnitude` in the handshake; `drop` notices; the origin, payload, PCM-length and idle limits; and close code 1011. A client written to the original task still works unchanged: it can ignore the extra handshake fields and any `drop` messages.

```text
client ──ws (binary audio)──▶ Fastify ──▶ [ffmpeg] ──▶ fft  (FFTW; fft.c, no arguments)
client ◀──ws (binary spectra)── Fastify ◀──────────────────────┘
client ◀──ws (text: config, drop)── Fastify
```

## Endpoint

`GET /fft?format=pcm|encoded` with `Upgrade: websocket`. Same origin as the site: `wss://visualization-playground.space/fft` in production, and `ws://localhost:5173/fft` through the Vite proxy in development.

| Query | Default | Meaning |
|---|---|---|
| `format=pcm` | ✓ | Client sends raw mono float32 little-endian samples at `sampleRate`. The bytes go straight to `fft` stdin. No resampling. |
| `format=encoded` | | Client sends container/codec bytes (WebM/Opus, Ogg, MP3, WAV…). The bytes go to `ffmpeg` stdin, and `ffmpeg` stdout goes to `fft` stdin. |

A plain `GET /fft` without an upgrade is **not** answered with the site's HTML page (`site.js` `NOT_PAGES` includes `fft$`).

## Admission (before any process starts)

Checked in this order. A refused connection is closed at once, and no process is spawned.

| Check | Close code | Reason text |
|---|---|---|
| `format` not `pcm` or `encoded` | 1008 | `bad format` |
| `Origin` present, its host ≠ the request `Host`, and not in `CORS_ORIGIN` **(addition)** | 1008 | `origin not allowed` |
| `active ≥ MAX_CONNECTIONS` (default 16) | 1013 | `too many connections` |

## Server → client

### 1. `config` (text, exactly once, first message)

```json
{
  "type": "config",
  "sampleRate": 44100,
  "fftSize": 1024,
  "hopSize": 512,
  "bins": 513,
  "frameBytes": 2052,
  "format": "pcm",
  "window": "hann",
  "magnitude": "raw"
}
```

- `sampleRate`, `fftSize`, `bins` and `frameBytes` are as in the server task. `bins = fftSize/2 + 1`, and `frameBytes = bins × 4`.
- **(addition)** `hopSize`: the number of new samples per spectrum. `format` echoes the accepted mode. `window` and `magnitude` describe the C program's output ([fft-program.md](./fft-program.md)): a symmetric Hann window and raw, unnormalized magnitudes.
- `fftSize` and `hopSize` are constants in `server/src/audio/config.js` (1024 and 512). They must equal `N` and `HOP` in `fft.c`, and a native test checks that they do.

### 2. Spectrum (binary, one per hop)

- Exactly `frameBytes` bytes: `bins` × float32 little-endian. Every binary message is one spectrum, always (pipe output is re-framed).
- `spectrum[k]` is the raw magnitude at `k × sampleRate / fftSize` Hz. A full-scale sine at a bin centre reads `(fftSize − 1) / 4 = 255.75`. Clients scale it (feature-dataset.md).
- The program starts with half a window of zeros. The first spectrum arrives after `hopSize` samples, and spectrum `f` covers `[f·hopSize − (fftSize − hopSize), f·hopSize + hopSize)` of the samples the analysis received. With `fftSize = 2·hopSize`, its centre is sample `f·hopSize`.
- Not sent when `socket.readyState !== OPEN`. Skipped (and counted) while `socket.bufferedAmount > 262,144` bytes.

### 3. `drop` (text, **addition**)

```json
{ "type": "drop", "where": "input", "bytes": 2048 }
{ "type": "drop", "where": "output", "frames": 37 }
```

- `input`: sent when an incoming binary message is dropped because the sink reports `writableNeedDrain`. In `pcm` mode, `bytes / 4` samples were never analysed.
- `output`: sent immediately before the next spectrum that is actually sent, after `frames` spectra were skipped.
- Messages keep their order with the spectra (one WebSocket), so a client can correct its frame-to-time mapping exactly (research R5).

## Client → server

- **Binary**: audio, as selected by `format`. In `pcm` mode each message's length MUST be a multiple of 4, or the connection closes with **1007** `pcm length` **(addition)**. The studio sends one hop per message (`hopSize × 4` bytes = 2 KiB).
- **Text**: reserved for future control messages and ignored.
- **Size**: at most 65,536 bytes per message. Larger messages close the connection with **1009**, sent by `ws` **(addition)**.
- **Rate**: real time. Faster input is accepted, but anything the analysis cannot take is dropped (reported with `drop`). It is never queued without bound.

## Closing and cleanup

| Code | Reason | Initiated by | When |
|---|---|---|---|
| 1000 | (client's) | client | normal stop |
| 1000 | `idle` **(addition)** | server | no binary message for `IDLE_TIMEOUT_MS` (default 60 s) |
| 1001 | — | server | server shutting down (`app.close()`) |
| 1007 | `pcm length` | server | see above |
| 1008 | `bad format` / `origin not allowed` | server | admission |
| 1009 | — | server (`ws`) | message too large |
| 1011 | `analysis stopped` **(addition)** | server | `fft` or `ffmpeg` exited or failed while the socket was open |
| 1013 | `too many connections` | server | admission |

Cleanup is one idempotent function, run on: socket `close` or `error`; child `exit` or `error`; the idle timer; and server close. It:
1. marks the session cleaned and decrements `active` (once);
2. ends `sink`, then sends `SIGTERM` to `ffmpeg` (if any) and `fft`, and `SIGKILL`s any that is still alive 1 s later;
3. closes the socket if it is still open, with the matching code above;
4. clears the idle timer and the session's entry in the registry.

Every child stdin and stdout has an `error` listener (EPIPE), so a broken pipe never throws.

## Guarantees (each has a test; see quickstart)

1. The first message is `config`. Every binary message is `frameBytes` long.
2. 1 kHz sine at 44.1 kHz: the strongest bin is 23 in both modes.
3. No `fft` or `ffmpeg` process for a connection is alive 1 s after it closes, by any route.
4. A killed child closes its socket with 1011. The server stays up and other sessions are unaffected.
5. Ten parallel clients get independent, correct spectra. Client 17 gets 1013 (default limit).
6. Sending 10× real time for 60 s keeps the server's memory within 10% (drop path), and `drop` notices account for every dropped byte.
7. Steady-state latency in `pcm` mode (last sample of a window in → its spectrum out at the server) is measured and recorded in the PR (research R11; target well under 60 ms).
8. If `FFT_BIN` does not exist, the server still starts (with a warning in the log). Each connection receives `config` and is then closed with 1011 when the spawn fails, and no process is left behind.
