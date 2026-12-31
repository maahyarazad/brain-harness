namespace BrainHarness.Audio;

internal static class Hann
{
    /// <summary>The window of fft.c: the angle in double, rounded to float, and the rest in float.</summary>
    public static float[] Window(int size)
    {
        var window = new float[size];
        for (var i = 0; i < size; i++)
            window[i] = 0.5f * (1.0f - MathF.Cos((float)(2.0 * Math.PI * i / (size - 1))));
        return window;
    }

    public static void CheckSize(int size)
    {
        if (size is < 16 or > 65536 || !int.IsPow2(size))
            throw new ArgumentOutOfRangeException(nameof(size), size, "The window must be a power of two from 16 to 65536.");
    }

    public static void CheckLengths(ISpectrumAnalyzer analyzer, ReadOnlySpan<float> frame, Span<float> magnitudes)
    {
        if (frame.Length != analyzer.Size)
            throw new ArgumentException($"A window has {analyzer.Size} samples (got {frame.Length}).", nameof(frame));
        if (magnitudes.Length != analyzer.Bins)
            throw new ArgumentException($"A spectrum has {analyzer.Bins} values (got {magnitudes.Length}).", nameof(magnitudes));
    }
}
