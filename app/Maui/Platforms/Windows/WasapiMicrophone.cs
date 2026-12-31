using System.Diagnostics;
using BrainHarness.App.Listening;
using BrainHarness.Audio;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace BrainHarness.App;

/// <summary>
/// Windows' default microphone (research R18). Without the system's sound effects where the device allows it, like the
/// website's microphone settings, and following the default when the person changes it.
/// </summary>
internal sealed class WasapiMicrophone : IMicrophone
{
    private WasapiRecorder? _recorder;

    public async Task StartAsync(IMicrophoneListener listener, CancellationToken cancel)
    {
        try
        {
            using (var devices = new MMDeviceEnumerator())
            {
                if (!devices.HasDefaultAudioEndpoint(DataFlow.Capture, Role.Console)) throw new MicrophoneException(MicrophoneProblem.Missing);
            }
            try
            {
                await OpenAsync(raw: true, listener, cancel);
            }
            catch (Exception e) when (e is not OperationCanceledException && MicrophoneProblem.OfWindows(e) == MicrophoneProblem.Lost)
            {
                await OpenAsync(raw: false, listener, cancel); // not every device can switch the effects off
            }
        }
        catch (Exception e) when (e is not (MicrophoneException or OperationCanceledException))
        {
            throw new MicrophoneException(MicrophoneProblem.OfWindows(e), e);
        }
    }

    public async Task StopAsync()
    {
        var recorder = _recorder;
        _recorder = null;
        if (recorder is not null) await recorder.DisposeAsync(); // waits for its thread: afterwards nothing arrives
    }

    private async Task OpenAsync(bool raw, IMicrophoneListener listener, CancellationToken cancel)
    {
        var builder = new WasapiRecorderBuilder().WithDefaultDeviceStreamRouting().WithSharedMode().WithEventSync().WithMmcssThreadPriority("Audio");
        if (raw) builder.WithRawMode();
        var recorder = await builder.BuildAsync(); // following the default device needs the asynchronous way
        try
        {
            cancel.ThrowIfCancellationRequested();
            var format = recorder.WaveFormat;
            var (sampleFormat, channels, rate) = (FormatOf(format), format.Channels, format.SampleRate);
            var mono = Array.Empty<float>();
            recorder.DataAvailable += (buffer, flags, _, qpcPosition) =>
            {
                var frames = buffer.Length / format.BlockAlign;
                if (mono.Length < frames) mono = new float[frames];
                MonoConverter.Convert(buffer, sampleFormat, channels, mono);
                listener.OnSamples(mono.AsSpan(0, frames), rate, EndOf(qpcPosition, flags, frames, rate));
            };
            recorder.RecordingStopped += (_, e) =>
            {
                if (e.Exception is not null) listener.OnFailed(MicrophoneProblem.OfWindows(e.Exception));
            };
            recorder.StartRecording();
            _recorder = recorder;
        }
        catch
        {
            await recorder.DisposeAsync();
            throw;
        }
    }

    /// <summary>
    /// When the last sample of a block was captured, in milliseconds since 1970. Windows gives the time of the first one,
    /// on the computer's counter, in units of 100 nanoseconds.
    /// </summary>
    private static double EndOf(long qpcPosition, AudioClientBufferFlags flags, int frames, int rate)
    {
        var now = (DateTime.UtcNow - DateTime.UnixEpoch).TotalMilliseconds;
        if (flags.HasFlag(AudioClientBufferFlags.TimestampError)) return now;
        var age = Stopwatch.GetTimestamp() * 1000.0 / Stopwatch.Frequency - qpcPosition / 10000.0 - frames * 1000.0 / rate;
        return age is >= 0 and < 2000 ? now - age : now; // some drivers give nonsense
    }

    private static SampleFormat FormatOf(WaveFormat format)
    {
        var plain = format is WaveFormatExtensible extensible ? extensible.ToStandardWaveFormat() : format;
        return (plain.Encoding, format.BitsPerSample) switch
        {
            (WaveFormatEncoding.IeeeFloat, 32) => SampleFormat.Float32,
            (WaveFormatEncoding.Pcm, 16) => SampleFormat.Int16,
            (WaveFormatEncoding.Pcm, 24) => SampleFormat.Int24,
            (WaveFormatEncoding.Pcm, 32) => SampleFormat.Int32,
            _ => throw new NotSupportedException($"The microphone's format is not known: {format}"),
        };
    }
}
