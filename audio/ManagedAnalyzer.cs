namespace BrainHarness.Audio;

/// <summary>A radix-2 FFT in plain C#, in double precision. Used in builds without FFTW (-p:UseFftw=false).</summary>
public sealed class ManagedAnalyzer : ISpectrumAnalyzer
{
    private readonly float[] _window;
    private readonly double[] _re, _im, _cos, _sin;
    private readonly int[] _reversed;

    public ManagedAnalyzer(int size)
    {
        Hann.CheckSize(size);
        Size = size;
        Bins = size / 2 + 1;
        _window = Hann.Window(size);
        _re = new double[size];
        _im = new double[size];
        _cos = new double[size / 2];
        _sin = new double[size / 2];
        for (var i = 0; i < size / 2; i++) (_sin[i], _cos[i]) = Math.SinCos(-2.0 * Math.PI * i / size);
        _reversed = new int[size];
        var bits = int.Log2(size);
        for (var i = 1; i < size; i++) _reversed[i] = (_reversed[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    }

    public int Size { get; }
    public int Bins { get; }

    public void Analyze(ReadOnlySpan<float> frame, Span<float> magnitudes)
    {
        Hann.CheckLengths(this, frame, magnitudes);
        var (re, im) = (_re, _im);
        for (var i = 0; i < Size; i++) re[_reversed[i]] = frame[i] * _window[i];
        Array.Clear(im);

        for (var half = 1; half < Size; half *= 2)
        {
            var step = Size / (2 * half);
            for (var start = 0; start < Size; start += 2 * half)
            {
                for (var k = 0; k < half; k++)
                {
                    var (a, b) = (start + k, start + k + half);
                    var (c, s) = (_cos[k * step], _sin[k * step]);
                    var x = re[b] * c - im[b] * s;
                    var y = re[b] * s + im[b] * c;
                    re[b] = re[a] - x;
                    im[b] = im[a] - y;
                    re[a] += x;
                    im[a] += y;
                }
            }
        }

        for (var i = 0; i < Bins; i++) magnitudes[i] = (float)Math.Sqrt(re[i] * re[i] + im[i] * im[i]);
    }

    public void Dispose()
    {
    }
}
