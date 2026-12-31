using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Audio.Tests;

/// <summary>§ Agreed numbers of sound-library.md, for FFTW and for the C# FFT.</summary>
public class AnalyzerTests
{
    /// <summary>"fftw" is what this build uses: FFTW, or the C# FFT again with -p:UseFftw=false.</summary>
    private static ISpectrumAnalyzer Create(string kind, int size)
    {
        if (kind == "managed") return new ManagedAnalyzer(size);
        Native.NeedsFftw();
        return Analyzers.Create(size);
    }

    public static TheoryData<string> Kinds => ["fftw", "managed"];

    [Theory]
    [InlineData("fftw", 1024, "web-client/src/__tests__/fixtures/fftc-parity.f32", 86)]
    [InlineData("managed", 1024, "web-client/src/__tests__/fixtures/fftc-parity.f32", 86)]
    [InlineData("fftw", 512, "tests/Server.Tests/Recorded/fft-512.f32", 172)]
    [InlineData("managed", 512, "tests/Server.Tests/Recorded/fft-512.f32", 172)]
    public void The_spectra_are_those_of_fft_c(string kind, int size, string file, int spectra)
    {
        var expected = Repository.Floats(file);
        List<float> actual = [];
        using var framer = new SpectrumFramer(Create(kind, size), size / 2);
        framer.Push(TestSignal.Create(), (_, magnitudes) => actual.AddRange(magnitudes));

        Assert.Equal(spectra, framer.Spectra);
        Assert.Equal(expected.Length, actual.Count);
        var worst = 0.0;
        for (var i = 0; i < expected.Length; i++)
        {
            var difference = Math.Abs((double)actual[i] - expected[i]);
            worst = Math.Max(worst, difference);
            Assert.True(difference <= 1e-4 + 1e-6 * expected[i], $"value {i}: {actual[i]} instead of {expected[i]}");
        }
        TestContext.Current.TestOutputHelper?.WriteLine($"{kind} {size}: largest difference {worst:G3}");
    }

    [Theory, MemberData(nameof(Kinds))]
    public void A_1_kHz_tone_has_its_highest_value_at_23(string kind)
    {
        List<int> peaks = [];
        using var framer = new SpectrumFramer(Create(kind, 512), 256);
        framer.Push(Tone.Sine(1000, 1), (_, magnitudes) => peaks.Add(Tone.Peak(magnitudes)));
        Assert.Equal(86, peaks.Count);
        Assert.All(peaks.Skip(1), peak => Assert.Equal(23, peak));
    }

    [Theory, MemberData(nameof(Kinds))]
    public void A_full_scale_tone_gives_a_quarter_of_the_window(string kind)
    {
        using var analyzer = Create(kind, 512);
        var spectrum = new float[257];
        analyzer.Analyze(Tone.Sine(23 * 22050.0 / 512, 512 / 22050.0), spectrum);
        Assert.InRange(spectrum[23], 127.25f, 128.25f);
    }

    [Theory, MemberData(nameof(Kinds))]
    public void Silence_is_silent(string kind)
    {
        using var analyzer = Create(kind, 512);
        var spectrum = new float[257];
        Array.Fill(spectrum, 9f);
        analyzer.Analyze(new float[512], spectrum);
        Assert.All(spectrum, v => Assert.InRange(v, 0f, 1e-3f));
    }

    [Theory, MemberData(nameof(Kinds))]
    public void Wrong_lengths_are_refused(string kind)
    {
        using var analyzer = Create(kind, 512);
        Assert.Equal((512, 257), (analyzer.Size, analyzer.Bins));
        Assert.Throws<ArgumentException>(() => analyzer.Analyze(new float[511], new float[257]));
        Assert.Throws<ArgumentException>(() => analyzer.Analyze(new float[512], new float[256]));
        Assert.Throws<ArgumentOutOfRangeException>(() => Create(kind, 500));
    }

    [Theory, MemberData(nameof(Kinds))]
    public void Analysing_allocates_no_memory(string kind)
    {
        using var analyzer = Create(kind, 512);
        var (frame, spectrum) = (Tone.Sine(1000, 512 / 22050.0), new float[257]);
        analyzer.Analyze(frame, spectrum);
        var before = GC.GetAllocatedBytesForCurrentThread();
        for (var i = 0; i < 100; i++) analyzer.Analyze(frame, spectrum);
        Assert.Equal(0, GC.GetAllocatedBytesForCurrentThread() - before);
    }

    /// <summary>Real time needs 86 spectra a second for each listener. Far below that would be a broken build.</summary>
    [Theory, MemberData(nameof(Kinds))]
    public void It_is_much_faster_than_real_time(string kind)
    {
        using var analyzer = Create(kind, 512);
        var (frame, spectrum) = (Tone.Sine(1000, 512 / 22050.0), new float[257]);
        for (var i = 0; i < 2000; i++) analyzer.Analyze(frame, spectrum);
        var watch = System.Diagnostics.Stopwatch.StartNew();
        for (var i = 0; i < 10000; i++) analyzer.Analyze(frame, spectrum);
        var microseconds = watch.Elapsed.TotalMicroseconds / 10000;
        TestContext.Current.TestOutputHelper?.WriteLine($"{kind}: {microseconds:F1} microseconds a spectrum");
        Assert.True(microseconds < 1000, $"{microseconds} microseconds");
    }

    [Theory, MemberData(nameof(Kinds))]
    public void Eight_threads_make_use_and_free_100_analyzers_each(string kind)
    {
        Create(kind, 512).Dispose(); // skips here when FFTW is missing
        var frame = Tone.Sine(1000, 512 / 22050.0);
        var wrong = 0;
        var threads = Enumerable.Range(0, 8).Select(_ => new Thread(() =>
        {
            var spectrum = new float[257];
            for (var i = 0; i < 100; i++)
            {
                var analyzer = Create(kind, 512);
                analyzer.Analyze(frame, spectrum);
                if (Tone.Peak(spectrum) != 23) Interlocked.Increment(ref wrong);
                if (i % 10 != 0) analyzer.Dispose(); // a forgotten one is freed by the garbage collector
                analyzer.Dispose();
            }
        })).ToList();
        threads.ForEach(t => t.Start());
        threads.ForEach(t => t.Join());
        GC.Collect();
        GC.WaitForPendingFinalizers();
        Assert.Equal(0, wrong);
    }

    [Fact]
    public void A_used_analyzer_can_be_forgotten_or_freed_twice()
    {
        Native.NeedsFftw();
        for (var i = 0; i < 50; i++) Analyzers.Create(512);
        GC.Collect();
        GC.WaitForPendingFinalizers();
        var analyzer = Analyzers.Create(512);
        analyzer.Dispose();
        analyzer.Dispose();
    }

#if USE_FFTW
    [Theory]
    [InlineData("windows", "/app/", "fftw3f.dll")]
    [InlineData("linux", "/app/", "libfftw3f.so.3", "libfftw3f.so")]
    [InlineData("android", "/app/", "libfftw3f.so.3", "libfftw3f.so")]
    [InlineData("macos", "/app/", "libfftw3f.dylib")]
    [InlineData("ios", "/x/Playground.app/", "@rpath/fftw3f.framework/fftw3f", "/x/Playground.app/Frameworks/fftw3f.framework/fftw3f")]
    [InlineData("maccatalyst", "/x/Playground.app/Contents/MonoBundle/", "@rpath/fftw3f.framework/fftw3f", "/x/Playground.app/Contents/MonoBundle/../Frameworks/fftw3f.framework/fftw3f")]
    public void Each_system_looks_for_its_own_file(string system, string folder, params string[] files) =>
        Assert.Equal(files, FftwNative.FilesFor(system, folder));

    [Fact]
    public void A_missing_library_is_named_with_every_place_that_was_tried()
    {
        string[] files = ["fftw-that-is-not-here", "/nowhere/fftw3f.framework/fftw3f"];
        var error = Assert.Throws<DllNotFoundException>(() => FftwNative.Load(files));
        foreach (var file in files) Assert.Contains(file, error.Message);
    }
#endif

    [Fact]
    public void The_library_says_what_it_uses()
    {
        Native.NeedsFftw();
#if USE_FFTW
        Assert.Matches(@"^FFTW 3\.\d+\.\d+ \(fftw-3\.\d+\.\d+.*\)$", Analyzers.Describe());
        using var analyzer = Analyzers.Create(512);
        Assert.IsType<FftwAnalyzer>(analyzer);
#else
        Assert.Equal("C# FFT (built without FFTW)", Analyzers.Describe());
#endif
        TestContext.Current.TestOutputHelper?.WriteLine(Analyzers.Describe());
    }
}
