# Contract: `/fft` on the C# server

**Implements**: FR-001, FR-003, FR-004 · **Decisions**: research R3, R6, R7 · **Code**: `server/Fft/`

The messages are those of [fft-websocket.md](../../006-sync-audio-visual/contracts/fft-websocket.md), which stays valid. This file says how the C# server keeps them, and what is different inside.

## Opening

1. `GET /fft` without a WebSocket upgrade: 404 with an empty body.
2. The WebSocket is accepted, then checked in this order. A refusal is a close code, so the page can tell why:

| Check | Close |
|---|---|
| `format` is `pcm` (also when missing) or `encoded` | 1008 `bad format` |
| `Origin` is missing, or its host is the request's `Host` (with or without port), or it is in `CORS_ORIGIN` | 1008 `origin not allowed` |
| Fewer than `maxConnections` are running | 1013 `too many connections` |

3. The first message is text: `{"type":"config","sampleRate":22050,"fftSize":512,"hopSize":256,"bins":257,"frameBytes":1028,"format":"pcm","window":"hann","magnitude":"raw"}`. Exactly these fields.
4. No ping messages are sent (`KeepAliveInterval = TimeSpan.Zero`), as today.

## While it runs

5. Binary messages are sound. Text messages are ignored and do not count as activity.
6. `pcm`: the samples go straight to a `SpectrumFramer`, in the receiving loop. Each spectrum is one binary message of `frameBytes` bytes, little-endian float32.
7. `encoded`: the bytes go to ffmpeg's input, and its output goes to the `SpectrumFramer`. Command line: `-loglevel error -fflags nobuffer -i pipe:0 -f f32le -ac 1 -ar <sampleRate> -flush_packets 1 pipe:1`.
8. Output: a queue feeds one sending loop. When more than `maxBufferedBytes` wait, new spectra are skipped. Just before the next one that is sent comes `{"type":"drop","where":"output","frames":n}`.
9. Input (`encoded` only): when more than `maxMessageBytes` already wait for ffmpeg, the message is dropped and `{"type":"drop","where":"input","bytes":n}` is sent at once.

## Ending

10. Codes: 1000 `idle`, 1000 with an empty reason when the client closed, 1001 `server shutting down`, 1007 `pcm length`, 1009 for a message that is too long, 1011 `analysis stopped`.
11. **Never cancel a pending receive to end a connection.** In .NET that breaks it without a close code. Instead, the close goes into the sending queue, the sending loop calls `CloseOutputAsync`, and the receiving loop waits up to one second for the client's answer. Only then `Abort()`.
12. The idle timer (`idleTimeoutMs`) starts with the connection and again with every binary message.
13. When the server stops (`ApplicationStopping`), every connection gets 1001. The host waits at most 5 seconds.
14. ffmpeg is ended with the connection: input closed, then `Kill(entireProcessTree: true)`. If the server itself is killed, ffmpeg ends because its input closes.
15. The connection count goes down exactly once, whatever happens.

## When FFTW is missing

16. The server starts anyway and writes an error to the log with the reason and the package to install (`libfftw3-single3`). A connection gets its `config` message and then 1011 `analysis stopped`, as today with a missing program. It does **not** use the C# FFT silently.

## Different from the Node server

| Node | C# | Visible? |
|---|---|---|
| One `fft` process per listener | FFTW inside the server | No |
| `drop` with `where: "input"` also for `pcm` | Never for `pcm`: the analysis takes microseconds | Fewer notices |
| `FFT_BIN` names the program | Not used; ignored when set | No |
| A killed FFT process gives 1011 | Cannot happen | No |

## Load

With 10 listeners sending in real time for 60 seconds, each gets every spectrum and the 17th connection is refused. Memory at 10 times real time grows by less than 10% over 60 seconds.
