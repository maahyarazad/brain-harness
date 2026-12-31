using System.Diagnostics;
using BrainHarness.Audio;
using BrainHarness.Server.Fft;
using BrainHarness.Server.Tests.Helpers;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>The real FFTW and the real ffmpeg, in real time. LONG_TESTS=1 runs the full minutes of SC-003.</summary>
[Collection(nameof(FftLiveTests))]
[CollectionDefinition(nameof(FftLiveTests), DisableParallelization = true)] // measures time and memory: nothing beside it
public class FftLiveTests
{
    private static readonly bool Long = Environment.GetEnvironmentVariable("LONG_TESTS") == "1";

    private static Task<TestServer> Start(Func<IAudioDecoder>? decoder = null)
    {
        Native.NeedsFftw();
        return TestServer.Start(analyzer: Analyzers.Create, decoder: decoder);
    }

    private static MediaSettings WithFfmpeg => TestServer.Options.Media with { Ffmpeg = TestServer.Options.Media.Ffmpeg with { Program = Native.FfmpegProgram } };

    private static void Say(string text) => TestContext.Current.TestOutputHelper?.WriteLine(text);

    [Fact]
    public async Task A_1_kHz_tone_in_real_time_loses_nothing()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server);
        await client.Stream(Tone.Sine(1000, 1));
        await client.WaitFor(86);
        await client.Close();
        Assert.Equal(86, client.Count);
        Assert.All(client.Spectra.Skip(1), s => Assert.Equal(23, Tone.Peak(s)));
    }

    [Fact]
    public async Task WebM_with_Opus_goes_through_ffmpeg()
    {
        Native.NeedsFfmpeg();
        var file = Path.Combine(Path.GetTempPath(), $"tone-{Guid.NewGuid():N}.webm");
        try
        {
            using (var ffmpeg = Process.Start(Native.FfmpegProgram, ["-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=1000:duration=5", "-c:a", "libopus", "-f", "webm", file]))
                await ffmpeg.WaitForExitAsync();
            await using var server = await Start(() => new FfmpegDecoder(WithFfmpeg));
            using var client = await FftClient.Connect(server, "format=encoded");
            foreach (var piece in (await File.ReadAllBytesAsync(file)).Chunk(4096))
            {
                await client.Send(piece);
                await Task.Delay(5);
            }
            await client.WaitFor(400); // 5 s are 430; ffmpeg keeps the last bit until its input ends
            await client.Close();
            Assert.All(client.Spectra.Skip(10).SkipLast(10), s => Assert.Equal(23, Tone.Peak(s)));
        }
        finally
        {
            File.Delete(file);
        }
    }

    [Fact]
    public async Task No_ffmpeg_is_left_a_second_after_its_client_vanished()
    {
        Native.NeedsFfmpeg();
        FfmpegDecoder? decoder = null;
        await using var server = await Start(() => decoder = new FfmpegDecoder(WithFfmpeg));
        using var client = await FftClient.Connect(server, "format=encoded");
        await Wait.Until(() => decoder is not null, "ffmpeg to start");
        using var process = Process.GetProcessById(decoder!.ProcessId);
        client.Vanish();
        await Wait.Until(() => process.HasExited, "ffmpeg to end", 1);
    }

    [Fact]
    public async Task Ten_tones_at_once_and_the_17th_listener()
    {
        await using var server = await Start();
        var seconds = Long ? 60 : 2;
        var clients = await Task.WhenAll(Enumerable.Range(0, 16).Select(_ => FftClient.Connect(server)));
        await Wait.Until(() => server.Listeners == 16, "16 listeners");
        using var extra = await FftClient.Connect(server);
        Assert.Equal((1013, "too many connections"), await extra.Closed());

        var ten = clients.Take(10).Select((client, i) => (Client: client, Hertz: 400 + 300 * i)).ToList();
        await Task.WhenAll(ten.Select(t => t.Client.Stream(Tone.Sine(t.Hertz, seconds))));
        var expected = seconds * 22050 / 256;
        foreach (var (client, hertz) in ten)
        {
            await client.WaitFor(expected);
            Assert.Equal(expected, client.Count);
            Assert.Single(client.Texts); // the config, no drop notice
            var peak = (int)Math.Round(hertz * 512 / 22050.0);
            Assert.All(client.Spectra.Skip(1), s => Assert.InRange(Tone.Peak(s), peak - 1, peak + 1));
        }
        Say($"10 listeners for {seconds} s: {expected} spectra each, none lost");
        foreach (var client in clients) client.Vanish();
    }

    [Fact]
    public async Task Memory_stays_flat_at_ten_times_real_time()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server, keep: false);
        var second = Tone.Sine(1000, 1);
        var seconds = Long ? 60 : 10;

        async Task Run(double duration)
        {
            var watch = Stopwatch.StartNew();
            while (watch.Elapsed.TotalSeconds < duration) await client.Stream(second, 10);
        }

        static long Memory()
        {
            GC.Collect();
            GC.WaitForPendingFinalizers();
            GC.Collect();
            using var process = Process.GetCurrentProcess();
            return process.WorkingSet64;
        }

        await Run(Long ? 5 : 3);
        var before = Memory();
        var count = client.Count;
        await Run(seconds);
        var after = Memory();
        Say($"{(client.Count - count) / seconds} spectra a second for {seconds} s: {before / 1048576} MB before, {after / 1048576} MB after");
        Assert.True(client.Count - count > 600 * seconds, "the client was not fast enough for this test");
        Assert.True(after <= before * 1.1, $"memory grew from {before} to {after}");
    }
}
