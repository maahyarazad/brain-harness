namespace BrainHarness.Audio;

/// <summary>Turns one window of samples into a spectrum. One object is used by one thread at a time.</summary>
public interface ISpectrumAnalyzer : IDisposable
{
    /// <summary>Samples per window.</summary>
    int Size { get; }

    /// <summary>Values per spectrum: Size / 2 + 1.</summary>
    int Bins { get; }

    /// <summary>Hann window, real FFT, sqrt(re² + im²), not scaled. Allocates no memory.</summary>
    void Analyze(ReadOnlySpan<float> frame, Span<float> magnitudes);
}
