using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Audio.Tests;

public class StreamingResamplerTests
{
    private static List<float> Resample(StreamingResampler resampler, float[] input, int block)
    {
        List<float> output = [];
        for (var i = 0; i < input.Length; i += block) resampler.Push(input.AsSpan(i, Math.Min(block, input.Length - i)), output);
        return output;
    }

    private static void AssertClose(IReadOnlyList<float> expected, IReadOnlyList<float> actual)
    {
        Assert.Equal(expected.Count, actual.Count);
        var worst = expected.Zip(actual, (a, b) => Math.Abs((double)a - b)).Max();
        TestContext.Current.TestOutputHelper?.WriteLine($"largest difference {worst:G3}");
        Assert.True(worst <= 1e-6, $"largest difference {worst}");
    }

    public static TheoryData<int, int> RatesAndBlocks => new(
        from rate in (int[])[48000, 44100] from block in (int[])[1, 7, 128, 1000] select (rate, block));

    [Theory, MemberData(nameof(RatesAndBlocks))]
    public void It_gives_what_the_web_client_gives(int fromRate, int block)
    {
        var recorded = Repository.Floats($"tests/Audio.Tests/Recorded/resampler-{fromRate}.f32");
        AssertClose(recorded, Resample(new StreamingResampler(fromRate, 22050), TestSignal.Create(), block));
    }

    [Fact]
    public void Equal_rates_pass_through()
    {
        var signal = TestSignal.Create();
        Assert.Equal(signal, Resample(new StreamingResampler(22050, 22050), signal, 1000));
    }

    [Fact]
    public void Going_up_in_rate_interpolates()
    {
        List<float> output = [];
        new StreamingResampler(1, 2).Push([0, 1, 2, 3], output);
        Assert.Equal([0, 0.5f, 1, 1.5f, 2, 2.5f], output);
    }

    [Fact]
    public void Reset_starts_again()
    {
        var signal = TestSignal.Create();
        var resampler = new StreamingResampler(48000, 22050);
        Resample(resampler, Tone.Sine(440, 0.1), 77);
        resampler.Reset();
        Assert.Equal(Resample(new StreamingResampler(48000, 22050), signal, 480), Resample(resampler, signal, 480));
    }

    [Theory]
    [InlineData(0, 22050)]
    [InlineData(48000, -1)]
    public void Rates_must_be_positive(double from, double to) => Assert.Throws<ArgumentException>(() => new StreamingResampler(from, to));
}
