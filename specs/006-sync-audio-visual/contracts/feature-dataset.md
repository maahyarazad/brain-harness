# Contract: feature frames and the downloadable dataset

> **Since 2026-12-31** sounds and music count, not only a voice: [sound-detection.md](../../009-sound-kaleidoscope-downloads/contracts/sound-detection.md). The fields `voice`, `voiceActive` and `voiceOnset` below are now `sound`, `soundActive` and `soundOnset`, with new rules. Each frame also has `above`, which is not stored. The download's `format` is `sync-audio-visual/features@2`.

> **2026-12-30:** the server is written in C# now, and its settings are in `server/media.config.jsonc`. The analysis is described in [sound-library.md](../../008-csharp-maui/contracts/sound-library.md) and [server-fft.md](../../008-csharp-maui/contracts/server-fft.md); the features below are unchanged.

**Implements**: spec FR-018, FR-019, FR-028, FR-038, Story 6 · **Decisions**: research R1, R12; revision R19, R24 · **Code**: `web-client/src/studio/audio/features.js`, `featureStore.js`

> **Changed 2026-12-29.** Every audio setting is now in `server/media.config.js`. The analysis runs at 22,050 Hz with a window of 512 and a hop of 256: 257 values (1,028 bytes) per spectrum, and 1,024-byte client messages. The frequency step (43 Hz) and the rate (86 spectra a second) are the same as at 44,100 / 1024 / 512, so the features keep their meaning; sounds above 11,025 Hz are no longer analysed. Numbers below that differ describe the earlier sizes.
> The 32 spectrum bands now span 20 Hz to 11,025 Hz, and `treble` 4 to 11 kHz. The browser low-pass filters before it lowers the rate (`resampler.js`).

> **Revised 2026-12-12.**
> - The raw magnitudes now come from the browser's own analysis: the GLSL engine or the CPU engine ([audio-analysis.md](./audio-analysis.md)). Both reproduce `fft.c`'s output, so every definition below is unchanged.
> - The parity tests also compare the features computed from each engine's spectra with those computed from `fft.c`'s.
> - The export gains one field, `engine`.

## The extractor (`features.js`)

```js
const extract = createFeatureExtractor({ sampleRate, fftSize, hopSize });   // from ANALYSIS (audio-analysis.md)
const frame = extract(rawMagnitudes /* Float32Array(bins): fft.c's scale, from either engine */, timestamp /* seconds */);
```

- Pure apart from its own small state (the previous bass level and 0.5 s of flux history, for onsets). No DOM, no clock, no randomness.
- `extract.reset()` clears the state (a new source).
- Throws if `magnitudes.length !== fftSize/2 + 1`.

### Definitions

Scaling first (the program's output is raw, [fft-program.md](./fft-program.md)): `m_k = raw_k · 4 / (fftSize − 1)` for `0 < k < fftSize/2`, and `raw_k · 2 / (fftSize − 1)` for `k = 0` and `k = fftSize/2`, so a full-scale sine at a bin centre gives `m = 1`.

`f_k = k · sampleRate / fftSize`, `P_k = m_k²`, `dB(S) = 10·log10(S + 1e-12)`, `fixed(dB) = clamp((dB + 60) / 60, 0, 1)`.

| Field | Formula |
|---|---|
| `bass` | `fixed(dB(Σ P_k for 20 ≤ f_k < 250))` |
| `mid` | `fixed(dB(Σ P_k for 250 ≤ f_k < 4000))` |
| `treble` | `fixed(dB(Σ P_k for 4000 ≤ f_k < 16000))`, or 0 if no bins (low sample rate) |
| `power` | `fixed(dB(Σ P_k for f_k ≥ 20))` |
| `spectrum[i]`, i = 0…31 | edges `e_i = 20 · (F/20)^(i/32)`, where `F = min(20000, sampleRate/2)`. Value `fixed(dB(Σ P_k for e_i ≤ f_k < e_{i+1}))`. An empty band uses the bin nearest its centre. |
| `centroid` | `Σ f_k·m_k / Σ m_k` over `f_k ≥ 20`, in Hz. 0 if `power`'s dB < −70. |
| `onset` | `flux = max(0, bassDb − prevBassDb)`. True if `flux > 3` and `flux > mean + 1.5·sd` of the flux over the last `round(0.5 · sampleRate / hopSize)` frames and ≥ 120 ms since the last onset. |
| `voice` | `fixed(dB(Σ P_k for 80 ≤ f_k < 4000))` |
| `voiceActive` | voice-like frame: `voice` dB ≥ −45, ≥ 9 dB above the noise floor (the lowest voice-range level of the last 2 s, leaving out digital silence under −100 dB; nothing counts until 20 frames of real sound have set it), voice-range power ≥ 50% of `power`, and spectral flatness (geometric / arithmetic mean of `P_k` in 80 Hz–4 kHz) ≤ 0.4. On after 4 voice-like frames in a row, off after 15 that are not. |
| `voiceOnset` | the onset rule above on the voice level, kept for up to 5 frames and reported on the first frame with `voiceActive` |
| `timestamp` | passed in: `(f·hopSize + droppedSamplesBefore(f)) / sampleRate` (syncClock). This is the centre of spectrum `f`'s window, and 0 for the first spectrum. Since 2026-12-12, frames dropped by the analyser's safety valve advance `f` like the server's skipped frames did. |

### Known answers (unit tests)

| Input (`sampleRate` 44100, `fftSize` 1024, raw magnitudes) | Expected |
|---|---|
| All zeros | every level 0, `centroid` 0, `onset` false |
| A single bin `raw = 255.75` (so `m = 1.0`) at 1 kHz (bin 23) | `mid` = 1, `bass` = `treble` = 0, `centroid` ≈ 990.5 Hz (bin 23's centre) |
| A single bin `m = 0.001` at bin 2 (86 Hz) | `bass` = `fixed(−60)` = 0 |
| A single bin `m = 0.1` at bin 2 (86 Hz) | `bass` = `fixed(−20)` ≈ 0.667 |
| Equal magnitude in bins 23 and 46 | `centroid` midway between their centres |
| A bass step from −40 dB to −10 dB after 1 s of steady −40 dB | `onset` true on the step frame only, and false for the next 120 ms |
| *(2026-12-12)* The parity fixture's 86 spectra (`fft.c`'s output) and the CPU engine's 86 spectra of the same signal | levels within 0.001, `centroid` within 1 Hz, and identical `onset`, `voiceActive` and `voiceOnset` on every frame |

## The stored dataset (`featureStore.js`)

- One store per audio session. Rows are appended in frame order.
- Capacity 103,360 rows (20 minutes at 86.13 rows/s). When full, the oldest row is dropped and `droppedFromStart` goes up.
- Kept column-wise in typed arrays (about 16 MB when full). `toJSON()` builds the objects below only on download.

## Export format (`Download data`)

File name: `sync-audio-visual-<source-slug>-<YYYYMMDD-HHMMSS>.json`. The format is a superset of the request's example. Its first four top-level keys and each frame's first five keys are exactly the request's.

```json
{
  "sampleRate": 44100,
  "fftSize": 1024,
  "hopSize": 512,
  "frames": [
    {
      "timestamp": 0,
      "spectrum": [0.12, 0.34, 0.56, 0.78, "… 32 values in total"],
      "bass": 0.82,
      "mid": 0.45,
      "treble": 0.71,
      "power": 0.77,
      "centroid": 1840.2,
      "onset": true,
      "voice": 0.66,
      "voiceActive": true
    }
  ],
  "format": "sync-audio-visual/features@1",
  "engine": "gpu-glsl",
  "source": { "kind": "mic", "label": "Microphone" },
  "startedAt": "2026-12-03T10:15:00.000Z",
  "window": "hann",
  "bands": { "bass": [20, 250], "mid": [250, 4000], "treble": [4000, 16000], "spectrum": { "count": 32, "minHz": 20, "maxHz": 20000, "scale": "log" } },
  "scale": { "kind": "dbfs-linear", "floorDb": -60, "ceilingDb": 0 },
  "droppedFromStart": 0
}
```

Rules:
- Numbers are rounded to 4 significant digits for the levels and spectrum, 0.1 Hz for `centroid`, and 1 µs for `timestamp`.
- `timestamp` values strictly increase. Without drops, consecutive values differ by exactly `hopSize / sampleRate` (11.61 ms at the defaults).
- `droppedFromStart > 0` means the file starts later than the source. Each frame's `timestamp` still counts from the source's start.
- *(2026-12-12)* `engine` says which analysis produced the frames:
  - `"gpu-glsl"`: every frame came from the GLSL engine;
  - `"cpu"`: every frame came from the CPU engine;
  - `"mixed"`: both engines contributed, for example after a CPU takeover or a lost context.

  It follows `format` in key order. The field is additive, so the format stays `@1`.
- If the store is empty, there is no download. The studio shows the note "No data yet: use the microphone first." (as `audioController.js` does since the studio became microphone-only).

### Tests

- `toJSON()` of a store fed with 3 known frames equals a fixture byte for byte (key order included). Since 2026-12-12, the fixture includes `engine`. A store fed by both engines exports `"mixed"`.
- Capacity: appending capacity + 10 rows keeps `size()` at capacity, `droppedFromStart` = 10, and the first exported timestamp is the 11th row's.
- `latestAtOrBefore(t)` returns the right row for exact, between-row, before-first and after-last times.
- An exported file parses with `JSON.parse`, and every frame has the 8 fields with in-range values.
