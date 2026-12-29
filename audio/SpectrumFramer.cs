namespace BrainHarness.Audio;

/// <param name="index">Counted from 0.</param>
/// <param name="magnitudes">Only valid during the call.</param>
public delegate void SpectrumHandler(long index, ReadOnlySpan<float> magnitudes);

/// <summary>
/// The loop of fft.c: after every <paramref name="hop"/> new samples the window slides on and is analysed. The window
/// starts as zeros. How the samples are cut into calls makes no difference. Owns the analyzer.
/// </summary>
public sealed class SpectrumFramer(ISpectrumAnalyzer analyzer, int hop) : IDisposable
{
    private readonly int _hop = hop >= 1 && hop <= analyzer.Size
        ? hop
        : throw new ArgumentOutOfRangeException(nameof(hop), hop, $"The hop must be from 1 to {analyzer.Size}.");
    private readonly float[] _frame = new float[analyzer.Size]; // the last `hop` places fill up with new samples
    private readonly float[] _magnitudes = new float[analyzer.Bins];
    private int _fresh;

    /// <summary>Made so far.</summary>
    public long Spectra { get; private set; }

    /// <summary>Takes any number of samples. Those that do not fill a hop wait for the next call.</summary>
    public void Push(ReadOnlySpan<float> samples, SpectrumHandler onSpectrum)
    {
        while (samples.Length > 0)
        {
            if (_fresh == 0) _frame.AsSpan(_hop).CopyTo(_frame);
            var n = Math.Min(samples.Length, _hop - _fresh);
            samples[..n].CopyTo(_frame.AsSpan(_frame.Length - _hop + _fresh));
            samples = samples[n..];
            _fresh += n;
            if (_fresh < _hop) return;
            _fresh = 0;
            analyzer.Analyze(_frame, _magnitudes);
            onSpectrum(Spectra++, _magnitudes);
        }
    }

    /// <summary>Forgets the samples. <see cref="Spectra"/> keeps counting.</summary>
    public void Restart()
    {
        Array.Clear(_frame);
        _fresh = 0;
    }

    public void Dispose() => analyzer.Dispose();
}
