namespace BrainHarness.Audio;

/// <summary>
/// A port of web-client/src/studio/audio/resampler.js, so the apps and the website hear the same. Going down in rate, a
/// 63-tap low-pass comes first; then linear interpolation, which continues from one block to the next.
/// Sums are in double, and rounded to float exactly where the JavaScript stores into a Float32Array.
/// </summary>
public sealed class StreamingResampler
{
    private const int Taps = 63;
    /// <summary>Where the filter cuts, as a share of the new rate.</summary>
    private const double Cutoff = 0.45;

    private readonly bool _same;
    private readonly double _step; // input samples per output sample
    private readonly double[]? _taps;
    private float[] _all = new float[Taps - 1]; // the 62 input samples before this block, then the block
    private float[] _filtered = [];
    private double _position; // relative to the start of the next block; below 0 is between the last block and this one
    private float _last;

    public StreamingResampler(double fromRate, double toRate)
    {
        if (!(fromRate > 0) || !(toRate > 0)) throw new ArgumentException("Sample rates must be positive.");
        _same = fromRate == toRate;
        _step = fromRate / toRate;
        if (toRate < fromRate) _taps = LowPass(Cutoff * toRate / fromRate);
    }

    /// <summary>Adds the converted samples to <paramref name="output"/>.</summary>
    public void Push(ReadOnlySpan<float> input, List<float> output)
    {
        if (_same)
        {
            output.AddRange(input);
            return;
        }
        var n = input.Length;
        if (n == 0) return;
        var samples = _taps is null ? input : Filter(input, _taps);
        var count = Math.Max(0, (int)Math.Ceiling((n - 1 - _position) / _step));
        var p = _position;
        for (var j = 0; j < count; j++, p += _step)
        {
            var i = (int)Math.Floor(p);
            double a = i < 0 ? _last : samples[i];
            double b = samples[i + 1];
            output.Add((float)(a + (b - a) * (p - i)));
        }
        _position = p - n;
        _last = samples[n - 1];
    }

    /// <summary>Starts again, as if nothing had been pushed.</summary>
    public void Reset()
    {
        _position = 0;
        _last = 0;
        Array.Clear(_all);
    }

    private ReadOnlySpan<float> Filter(ReadOnlySpan<float> input, double[] taps)
    {
        const int before = Taps - 1;
        if (_all.Length < before + input.Length) Array.Resize(ref _all, before + input.Length);
        if (_filtered.Length < input.Length) _filtered = new float[input.Length];
        input.CopyTo(_all.AsSpan(before));
        for (var i = 0; i < input.Length; i++)
        {
            var sum = 0.0;
            for (var k = 0; k < Taps; k++) sum += taps[k] * _all[i + k]; // the filter is symmetric
            _filtered[i] = (float)sum;
        }
        _all.AsSpan(input.Length, before).CopyTo(_all);
        return _filtered.AsSpan(0, input.Length);
    }

    /// <summary>A windowed sinc (Hamming) with a gain of 1 at 0 Hz.</summary>
    private static double[] LowPass(double cutoff)
    {
        const double middle = (Taps - 1) / 2.0;
        var h = new double[Taps];
        for (var i = 0; i < Taps; i++)
        {
            var x = i - middle;
            var sinc = x == 0 ? 2 * cutoff : Math.Sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
            h[i] = sinc * (0.54 - 0.46 * Math.Cos(2 * Math.PI * i / (Taps - 1)));
        }
        var sum = h.Sum();
        for (var i = 0; i < Taps; i++) h[i] /= sum;
        return h;
    }
}
