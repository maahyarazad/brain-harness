using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Audio.Tests;

public class SpectrumFramerTests
{
    private static SpectrumFramer Create() => new(new ManagedAnalyzer(512), 256);

    private static List<float> Spectra(SpectrumFramer framer, IEnumerable<float[]> blocks)
    {
        List<float> all = [];
        foreach (var block in blocks) framer.Push(block, (_, magnitudes) => all.AddRange(magnitudes));
        return all;
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(255, 0)]
    [InlineData(256, 1)]
    [InlineData(511, 1)]
    [InlineData(22050, 86)]
    public void N_samples_give_one_spectrum_for_every_full_hop(int samples, int spectra)
    {
        using var framer = Create();
        List<long> indexes = [];
        framer.Push(new float[samples], (index, _) => indexes.Add(index));
        Assert.Equal(Enumerable.Range(0, spectra).Select(i => (long)i), indexes);
        Assert.Equal(spectra, framer.Spectra);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(3)]
    [InlineData(7)]
    [InlineData(4096)]
    [InlineData(0)] // random sizes
    public void The_size_of_the_blocks_makes_no_difference(int size)
    {
        var signal = TestSignal.Create();
        using var whole = Create();
        using var cut = Create();
        var random = new Random(8);
        List<float[]> blocks = [];
        for (var i = 0; i < signal.Length; i += blocks[^1].Length)
            blocks.Add(signal[i..Math.Min(signal.Length, i + (size > 0 ? size : random.Next(1, 2000)))]);
        Assert.Equal(Spectra(whole, [signal]), Spectra(cut, blocks));
    }

    [Fact]
    public void Restart_forgets_the_samples_and_keeps_counting()
    {
        var tone = Tone.Sine(1000, 1);
        using var fresh = Create();
        using var used = Create();
        Spectra(used, [Tone.Sine(300, 0.1)]);
        var before = used.Spectra;
        used.Restart();
        Assert.Equal(before, used.Spectra);
        Assert.Equal(Spectra(fresh, [tone]), Spectra(used, [tone]));
        Assert.Equal(before + fresh.Spectra, used.Spectra);
    }

    [Fact]
    public void Pushing_allocates_no_memory()
    {
        using var framer = Create();
        var block = new float[1000];
        SpectrumHandler nothing = (_, _) => { };
        framer.Push(block, nothing);
        var before = GC.GetAllocatedBytesForCurrentThread();
        for (var i = 0; i < 100; i++) framer.Push(block, nothing);
        Assert.Equal(0, GC.GetAllocatedBytesForCurrentThread() - before);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(513)]
    public void A_wrong_hop_is_refused(int hop) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => new SpectrumFramer(new ManagedAnalyzer(512), hop));
}
