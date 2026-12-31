# Contract: the sound library and its settings file

**Implements**: FR-003, FR-005, FR-013 · **Decisions**: research R3, R4, R5, R17 · **Code**: `audio/` (project `BrainHarness.Audio`, .NET 11, no other packages), `server/media.config.jsonc`

Used by the server and by the apps. Nothing in it knows about WebSockets, microphones or screens.

## The settings file

`server/media.config.jsonc`, exactly:

```jsonc
// Every sound setting of the server and of the Windows and Android apps, in one place.
// Change a value here and restart the server. The apps take this file with them when they are built.
//
// - The values marked "env" can also be set in server/.env, which wins over this file (server only).
// - The values in effect: dotnet run --project server -- --check
// - On connecting, the server tells the browser the sample rate and the FFT sizes, so the web client follows them.
// - No video is processed here: "Record video" runs in the browser, or in the app's web view
//   (web-client/src/studio/core/videoRecorder.js).
{
  // The sound a client sends to /fft?format=pcm: raw samples with no header, little-endian.
  "input": {
    // Hz. env: SAMPLE_RATE (8000 to 192000). The server does not resample; the web client and the apps do.
    // Half this, 11,025 Hz, is the highest sound analysed: plenty for a voice.
    "sampleRate": 22050,
    "channels": 1,
    "sampleFormat": "f32le", // 32-bit float, little-endian (ffmpeg's name for it)
    "bytesPerSample": 4
  },

  // The FFT, done by the FFTW library.
  // Rules: size is a power of two, and hop is half of it (the web client's timing relies on that).
  // The voice detection is tuned for about 43 Hz per value and 86 spectra a second. To keep both, change sampleRate,
  // size and hop by the same factor: 44100/1024/512 is the earlier setting, with twice the data.
  "fft": {
    "size": 512, // samples per window: 23.2 ms. Each spectrum has size / 2 + 1 = 257 values (1,028 bytes)
    "hop": 256, // new samples per spectrum: 86 spectra a second. Also the web client's message size (1,024 bytes)
    "window": "hann",
    "magnitude": "raw" // not scaled; the web client scales it
  },

  // ffmpeg, used only by the server for /fft?format=encoded (MP3, WebM and so on). The studio and the apps don't use it.
  // Its output is always input.sampleRate, input.channels and input.sampleFormat above.
  "ffmpeg": {
    "program": "ffmpeg", // env: FFMPEG_BIN
    "logLevel": "error",
    "inputFlags": ["-fflags", "nobuffer"], // start decoding at once
    "outputFlags": ["-flush_packets", "1"] // hand over every packet at once
  },

  // The server's limits on /fft.
  "limits": {
    "maxConnections": 16, // listeners at once; more are refused with close code 1013. env: MAX_CONNECTIONS (1 to 1000)
    "idleTimeoutMs": 60000, // close after this long without sound. env: IDLE_TIMEOUT_MS (1000 to 86400000)
    "maxMessageBytes": 65536, // largest message a client may send (the web client sends 1,024 bytes)
    "maxBufferedBytes": 131072 // spectra waiting for a slow client (about 1.5 s); above this they are skipped
  },

  // Only the Windows and Android apps.
  "app": {
    // Hz asked from an Android phone's microphone. Windows uses the microphone's own rate. Both become input.sampleRate.
    "androidMicrophoneRate": 48000
  }
}
```

## `MediaSettings`

1. `MediaSettings.Load(string path)` and `MediaSettings.Parse(string json)` return an immutable record with the names of the file in C# spelling (`Input.SampleRate`, `Fft.Size`, …) and the derived `Bins` and `FrameBytes`.
2. Comments and trailing commas are allowed. An unknown setting is an error that names it, so a typing mistake is noticed.
3. A wrong value throws `InvalidOperationException` with the setting's name, the rule and the value: `media.config.jsonc: fft.size must be a power of two from 64 to 65536, and fft.hop half of it (got 500 and 250)`.
4. JSON is read with a source-generated context, because the Android app is trimmed.

## `ISpectrumAnalyzer`

```csharp
public interface ISpectrumAnalyzer : IDisposable
{
    int Size { get; }                                                      // samples per window
    int Bins { get; }                                                      // Size / 2 + 1
    void Analyze(ReadOnlySpan<float> frame, Span<float> magnitudes);       // Hann window, real FFT, sqrt(re² + im²)
}
```

1. The window is `0.5 × (1 − cos(2πi / (N − 1)))`, calculated in double, rounded to float, then `0.5f * (1.0f - cos)` in float, as in `fft.c`.
2. `Analyze` allocates no memory. One object is used by one thread at a time; different objects may run at the same time.
3. Wrong lengths throw `ArgumentException`.
4. `FftwAnalyzer`: FFTW in single precision with `FFTW_ESTIMATE`. Every planner call (`fftwf_plan_dft_r2c_1d`, `fftwf_destroy_plan`) holds one static lock. Memory comes from `fftwf_malloc` and is freed once, also when `Dispose` is forgotten.
5. `ManagedAnalyzer`: a radix-2 FFT in double precision, plain C#.

## `Analyzers`

1. `Analyzers.Create(int size)` returns the `FftwAnalyzer`, or the `ManagedAnalyzer` in a build with `-p:UseFftw=false`. It never changes to the other by itself: if FFTW cannot be loaded it throws `DllNotFoundException` with the reason.
2. `Analyzers.Describe()` returns what is used, for example `FFTW 3.3.10 (fftw-3.3.10-sse2)` from the library's `fftwf_version` text, or `C# FFT (built without FFTW)`, or `FFTW is not available: <reason>`.
3. The native file is `fftw3f.dll` (Windows), `libfftw3f.so.3` (Ubuntu's package `libfftw3-single3`), or `libfftw3f.so` (in the Android app). On Apple systems it is `libfftw3f.dylib` for the server and the tests on a Mac, and `fftw3f.framework/fftw3f` inside the Mac and the iPhone app.

## `SpectrumFramer`: the loop of `fft.c`

```csharp
public delegate void SpectrumHandler(long index, ReadOnlySpan<float> magnitudes);
public sealed class SpectrumFramer(ISpectrumAnalyzer analyzer, int hop) : IDisposable
{
    public long Spectra { get; }                                                // made so far
    public void Push(ReadOnlySpan<float> samples, SpectrumHandler onSpectrum);  // any number of samples
    public void Restart();                                                      // zeros again; Spectra keeps counting
}
```

1. The frame starts as zeros. After every `hop` new samples it slides and is analysed.
2. Samples that do not fill a hop wait for the next `Push`.
3. The result does not depend on how the samples are cut into calls.
4. `magnitudes` is only valid during the call.

## `StreamingResampler`

A port of `web-client/src/studio/audio/resampler.js`, so the app and the website hear the same: 63-tap Hamming-windowed sinc with a cut-off of 0.45 × the new rate, only when going down, then linear interpolation that continues across blocks. `Push(ReadOnlySpan<float> input, List<float> output)`, `Reset()`. Equal rates pass the samples through. All sums are in double, stored as float where the JavaScript stores into a `Float32Array`.

## `MonoConverter`

`MonoConverter.Convert(ReadOnlySpan<byte> bytes, SampleFormat format, int channels, Span<float> mono)` returns the number of samples.

1. Formats: `Float32`, `Int16`, `Int24`, `Int32`, little-endian. Integers are divided by 32768, 8388608 and 2147483648.
2. Several channels are averaged, as browsers do.
3. An incomplete last frame is ignored.

## Agreed numbers (tests)

| What | Expected |
|---|---|
| The existing recording `web-client/src/__tests__/fixtures/fftc-parity.f32` (44,100 Hz, 1024/512, 86 × 513 values) | every value within `1e-4 + 1e-6 × value`, for both analyzers |
| The new recording `fft-512.f32` (22,050 Hz, 512/256) | the same tolerance |
| One second of a 1 kHz tone at 22,050 Hz | 86 spectra, highest value at index 23 |
| A full-scale tone at the centre of index 23 | 127.75 ± 0.5 |
| Silence | every value below 1e-3 |
| Resampler recordings, 48,000 and 44,100 to 22,050 Hz | every sample within 1e-6 |

The test signal is `web-client/src/studio/audio/analysis/testSignal.js`. It uses only + − × ÷ and whole-number steps, so its C# port gives exactly the same samples (SHA-256 in the recording's JSON file).
