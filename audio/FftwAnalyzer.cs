using static BrainHarness.Audio.FftwNative;

namespace BrainHarness.Audio;

/// <summary>FFTW in single precision: the FFT of fft.c, inside this process.</summary>
public sealed unsafe class FftwAnalyzer : ISpectrumAnalyzer
{
    private readonly float[] _window;
    private float* _input;
    private float* _output; // Bins pairs (re, im)
    private nint _plan;

    public FftwAnalyzer(int size)
    {
        Hann.CheckSize(size);
        Size = size;
        Bins = size / 2 + 1;
        _window = Hann.Window(size);
        _input = (float*)fftwf_malloc((nuint)size * sizeof(float));
        _output = (float*)fftwf_malloc((nuint)Bins * 2 * sizeof(float));
        if (_input == null || _output == null) throw new OutOfMemoryException("FFTW got no memory.");
        lock (Planner) _plan = fftwf_plan_dft_r2c_1d(size, _input, _output, Estimate);
        if (_plan == 0) throw new InvalidOperationException($"FFTW made no plan for {size} samples.");
    }

    ~FftwAnalyzer() => Free();

    public int Size { get; }
    public int Bins { get; }

    public void Analyze(ReadOnlySpan<float> frame, Span<float> magnitudes)
    {
        ObjectDisposedException.ThrowIf(_plan == 0, this);
        Hann.CheckLengths(this, frame, magnitudes);
        for (var i = 0; i < frame.Length; i++) _input[i] = frame[i] * _window[i];
        fftwf_execute(_plan);
        for (var i = 0; i < magnitudes.Length; i++)
        {
            var (re, im) = (_output[2 * i], _output[2 * i + 1]);
            magnitudes[i] = MathF.Sqrt(re * re + im * im);
        }
        GC.KeepAlive(this);
    }

    public void Dispose()
    {
        Free();
        GC.SuppressFinalize(this);
    }

    private void Free()
    {
        if (_plan != 0)
        {
            lock (Planner) fftwf_destroy_plan(_plan);
            _plan = 0;
        }
        if (_input != null) fftwf_free(_input);
        if (_output != null) fftwf_free(_output);
        _input = _output = null;
    }
}
