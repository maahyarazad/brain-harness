# Contract: the `fft` program (FFTW) and its own deploy action

> **2026-12-30:** the server is written in C# now and uses FFTW as a library ([sound-library.md](../../008-csharp-maui/contracts/sound-library.md)). No `fft` program runs on the server any more, and its deploy workflow is gone. `fft.c` stays as the reference for the tests; `web-client/scripts/makeFftFixture.js` makes the parity fixture.

**Implements**: spec FR-005 to FR-007, FR-012; since 2026-12-12 also FR-033 (the parity fixture) · **Decisions**: research R2, R3, R8, R24 · **Code**: `fft.c` (repository root, the user's program, unchanged), `.github/workflows/deploy-fft.yml`

> **Changed 2026-12-29.** Every audio setting is now in `server/media.config.js`. The analysis runs at 22,050 Hz with a window of 512 and a hop of 256: 257 values (1,028 bytes) per spectrum, and 1,024-byte client messages. The frequency step (43 Hz) and the rate (86 spectra a second) are the same as at 44,100 / 1024 / 512, so the features keep their meaning; sounds above 11,025 Hz are no longer analysed. Numbers below that differ describe the earlier sizes.
> `fft.c` takes the window and hop as arguments (`fft 512 256`), which the server passes. Without arguments it is still 1024 and 512, byte for byte the earlier program, so it can be deployed before the server. Bad arguments: exit code 2.

> **2026-12-12:** the program is unchanged and still deployed for `/fft`. The studio no longer runs it, but its browser analysis reproduces it exactly, and the parity fixture at the end of this contract proves that.

`fft.c` is the program that is compiled on the server. It is kept at the root of the repository exactly as the user supplied it. **Only its own GitHub Action** builds it and puts it on the server. No other workflow compiles, replaces or deletes the installed binary.

## What the program does (as written)

| Property | Value in `fft.c` |
|---|---|
| FFT size `N` | 1024 (`#define N`) |
| Hop | 512 (`#define HOP`), 50% overlap |
| Bins | 513 (`N/2 + 1`) → **2052 bytes** per spectrum |
| Arguments | none (`main(void)`) |
| Input | float32 mono, native byte order (little-endian on x86-64 and ARM64), read `HOP` samples at a time with `fread` |
| Start | the frame buffer starts as zeros, so the first spectrum is written after the first 512 samples. Its window is 512 zeros followed by samples 0–511. |
| Frame `f` covers | samples `[f·512 − 512, f·512 + 512)` of the input (negative positions are the initial zeros). Its centre is sample `f·512`. |
| Window | symmetric Hann, `0.5·(1 − cos(2πi/(N−1)))`, so `Σw = (N−1)/2 = 511.5` |
| Transform | `fftwf_plan_dft_r2c_1d(N, …, FFTW_ESTIMATE)`, single precision, planned once per process. (It was `FFTW_MEASURE`, which benchmarked algorithms before reading any input: 25 s per connection on the production instance, so every chunk in that time was dropped. Changed on 2026-12-03.) |
| Output value | raw magnitude `sqrt(re² + im²)`, not normalized. A full-scale sine at a bin centre reads `(N−1)/4 = 255.75`. |
| Output | 513 float32 per frame, `fwrite` then `fflush(stdout)` after every frame, nothing else on stdout |
| End | `fread` returns fewer than 512 samples at EOF (the partial chunk is discarded); the program frees everything and exits 0 |
| Broken pipe | the default `SIGPIPE` ends it, so it cannot be orphaned spinning |

**Normalization happens in the browser** (`features.js`): `m_k = raw_k × 4 / (N−1)` for `0 < k < N/2`, and `× 2 / (N−1)` for `k = 0` and `k = N/2`. After that, a full-scale sine reads 1.0 at a bin centre, or 0.85 to 1.0 between bin centres (Hann scalloping).

## Server task checklist: status

Verified on 2026-12-03 by compiling `fft.c` unchanged against a direct-DFT stand-in for FFTW and feeding it generated audio:

| Item | Status | Evidence |
|---|---|---|
| Reads with a loop around `fread`, handles short reads | ✓ | `fread` blocks until `HOP` items or EOF, looping over partial pipe reads. Chunked input gives the same output as one write (automated test). |
| float32 LE mono input; hop documented | ✓ | hop 512, as above |
| Writes exactly `BINS` floats per frame, nothing else | ✓ | 1 s of input gave 176,472 bytes = 86 × 2052. The program prints nothing else. |
| Flushes stdout after every frame | ✓ | `fflush(stdout)` per frame |
| Exits cleanly on stdin EOF | ✓ | exit 0. 1000 samples gave 1 frame, and the partial second chunk was discarded. |
| 1 kHz test tone peaks at bin 23 | ✓ | Peak bin 23, raw magnitude 247.9 (1 kHz falls at bin 23.22) |
| Compiles warning-free | ✓ | `gcc -O2 -Wall -Wextra` in the default `gnu17` mode. **Not** with `-std=c11`, where `M_PI` is undefined. |

**No change to `fft.c` is required** for this feature. These are possible later improvements, each to go through the action below: error checks on allocation and planning, `FFTW_ESTIMATE` or a wisdom file to shorten the per-connection planning time, and a `#define _DEFAULT_SOURCE` for strict-mode builds.

## Build command (everywhere)

```bash
cc -O2 -Wall -Wextra -o fft fft.c -lfftw3f -lm      # needs libfftw3-dev (Ubuntu/Debian) or fftw (Homebrew)
```

Local development: run it at the repository root. That produces `./fft`, which is git-ignored (`/fft`), and the server's default `FFT_BIN` in development points there. `server/package.json` gets the same line as `"build:fft"` (`cd .. && cc …`).

## The deploy action: `.github/workflows/deploy-fft.yml`

**Triggers**: `push` to `main` with `paths: ["fft.c", ".github/workflows/deploy-fft.yml"]`; `workflow_dispatch`. Concurrency group `deploy-fft`, never cancelled in progress.

**Job steps**:
1. **Build and check on the runner** (nothing is uploaded unless this passes):
   - `sudo apt-get install -y libfftw3-dev ffmpeg`, then the build command above.
   - Run `node --test server/test/native/fftProgram.test.js` with `FFT_BIN=$PWD/fft`. The test uses only Node built-ins, so it needs no `npm ci`.
2. **Set up SSH**: the same secret check and host-key scan as the other deploy workflows.
3. **On the instance** (over SSH, `set -e`):
   - Install `build-essential` and `libfftw3-dev` if `dpkg -s` reports either missing.
   - `mkdir -p /var/www/brain-harness/fft`, and upload `fft.c` as `fft.c.new` (over stdin, like the `.env` step).
   - Compile `fft.c.new` → `fft.new` with the build command.
   - **Check on the instance**: `head -c 176400 /dev/zero | ./fft.new | wc -c` must print `176472` (1 s of input gives 86 frames of 2052 bytes), and the exit status must be 0.
   - Keep the current binary as `fft.prev`, then `mv -f fft.new fft` and `mv -f fft.c.new fft.c`. The rename is atomic within the folder: open connections keep the old program, and new connections start the new one. No server restart is needed.
   - If any check fails: delete `fft.new` and `fft.c.new`, leave `fft` untouched, and fail the job.
4. **Report**: print `sha256sum fft fft.c` from the instance, so the installed build can be matched to the commit.

**Rollback**: on the instance, `mv -f fft.prev fft`. The usual route is to revert `fft.c` on `main`, which runs the action again.

## What the other workflows do with it

| Workflow | Does |
|---|---|
| `deploy-server.yml` | Never compiles or touches `/var/www/brain-harness/fft`. Writes `FFT_BIN=/var/www/brain-harness/fft/fft` into the server's `.env`. Installs `ffmpeg` if it is missing (encoded mode). For its own tests, it builds a **throwaway** copy of `fft.c` in `$RUNNER_TEMP` and runs the server's route tests with `REQUIRE_NATIVE=1`. That copy is never uploaded. |
| `deploy-web-client.yml` | Unchanged |
| `deploy/setup-ec2.sh` | Creates `/var/www/brain-harness/fft` (owned by `ubuntu`) and installs `ffmpeg`. Then: "run the Deploy FFT workflow once". |

## Tests of the program (`server/test/native/fftProgram.test.js`)

These run against `FFT_BIN`. They skip with a reason when it is missing, and fail when `REQUIRE_NATIVE=1`.

| Check | Expectation |
|---|---|
| 1 s of a 1 kHz full-scale sine at 44.1 kHz | 86 frames × 2052 bytes. Peak bin 23. Raw magnitude between 0.85 × 255.75 and 255.75. |
| A sine at bin 23's exact centre (990.5 Hz) | raw magnitude 255.75 ± 0.5 |
| Silence | every value < 1e-3 |
| The same input in 1-, 3-, 7- and 4,096-byte writes with pauses | output identical to a single write |
| Exactly 512 samples written, stdin left open, wait 200 ms | exactly one frame already readable (flush per frame) |
| Close stdin | exit 0 within 200 ms. A trailing partial chunk produces no frame. |
| Frame count for `n` samples | `floor(n / 512)` |
| Server constants | `FFT_SIZE = 1024`, `HOP_SIZE = 512` and `FRAME_BYTES = 2052` in `server/src/audio/config.js` match the measured output |

## The browser parity fixture (added 2026-12-12)

The studio's browser analysis reproduces this program ([audio-analysis.md](./audio-analysis.md)). To prove it, the program's own output for a generated signal is committed as a fixture:

| File | What |
|---|---|
| `server/test/manual/makeFftFixture.js` | `node server/test/manual/makeFftFixture.js [--fft <path>]`. Pipes `paritySignal()` (`web-client/src/studio/audio/analysis/testSignal.js`, imported by relative path) through `fft`, and writes the two files below. |
| `web-client/src/__tests__/fixtures/fftc-parity.f32` | 86 frames × 513 float32 little-endian (176,472 bytes) |
| `web-client/src/__tests__/fixtures/fftc-parity.json` | `{ frames, bins, sha256, signal, fftC }`; `fftC` is the SHA-256 of `fft.c` at generation |
| `server/test/native/fftFixture.test.js` | Runs the current `FFT_BIN` on the same signal and checks it against the committed file within `1e-4 + 1e-6·|value|`. FFTW may choose different SIMD code on another CPU, so last-bit differences are allowed. Also checks that the file's SHA-256 matches the sidecar. Skips without the binary, and fails when `REQUIRE_NATIVE=1`. |

When `fft.c` changes, `deploy-fft.yml` can run `fftFixture.test.js` with the other program tests (it needs only Node built-ins). If the change is intended, regenerate the fixture and commit both files in the same change.
