namespace BrainHarness.Audio;

/// <summary>The FFT of this build: FFTW, or the C# one with -p:UseFftw=false. It never changes to the other by itself.</summary>
public static class Analyzers
{
#if USE_FFTW
    /// <exception cref="DllNotFoundException">FFTW cannot be loaded. The message says why.</exception>
    public static ISpectrumAnalyzer Create(int size) => new FftwAnalyzer(size);

    /// <summary>Why the FFT cannot be used, or null when it can.</summary>
    public static string? Problem()
    {
        try
        {
            _ = FftwNative.Version;
            return null;
        }
        catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException)
        {
            return e.Message;
        }
    }

    /// <summary>For example "FFTW 3.3.10 (fftw-3.3.10-sse2)".</summary>
    public static string Describe()
    {
        if (Problem() is { } problem) return $"FFTW is not available: {problem}";
        var version = FftwNative.Version;
        return $"FFTW {version.Split('-').ElementAtOrDefault(1)} ({version})";
    }
#else
    public static ISpectrumAnalyzer Create(int size) => new ManagedAnalyzer(size);

    public static string? Problem() => null;

    public static string Describe() => "C# FFT (built without FFTW)";
#endif
}
