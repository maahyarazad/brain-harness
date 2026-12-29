namespace BrainHarness.Server.Fft;

internal delegate void SamplesHandler(ReadOnlySpan<float> samples);

/// <summary>Turns the bytes of a sound file or stream into samples, for /fft?format=encoded. One for each connection.</summary>
internal interface IAudioDecoder : IAsyncDisposable
{
    /// <summary>Takes bytes and returns at once. False when too many already wait: then these are dropped.</summary>
    bool TryWrite(ReadOnlySpan<byte> bytes);

    /// <summary>Hands over the samples until the decoder ends, which it does by itself only when something went wrong.</summary>
    Task ReadAsync(SamplesHandler onSamples);
}
