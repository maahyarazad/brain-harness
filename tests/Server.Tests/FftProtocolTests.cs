using System.Diagnostics;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using BrainHarness.Audio;
using BrainHarness.Server.Fft;
using BrainHarness.Server.Tests.Helpers;
using BrainHarness.Tests;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>The rules of server-fft.md, by number, with stand-ins for FFTW and ffmpeg.</summary>
public class FftProtocolTests
{
    private static readonly float[] Hop = new float[256];

    /// <summary>Writes a running number into the first value of each spectrum.</summary>
    private sealed class Counter(int size, int failAfter = int.MaxValue) : ISpectrumAnalyzer
    {
        private int _count;
        public int Size => size;
        public int Bins => size / 2 + 1;
        public bool Freed { get; private set; }
        public void Dispose() => Freed = true;

        public void Analyze(ReadOnlySpan<float> frame, Span<float> magnitudes)
        {
            if (_count >= failAfter) throw new InvalidOperationException("broken on purpose");
            magnitudes.Clear();
            magnitudes[0] = _count++;
        }
    }

    /// <summary>In place of ffmpeg: the bytes are samples already.</summary>
    private sealed class PassThrough : IAudioDecoder
    {
        private readonly TaskCompletionSource _end = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly System.Threading.Channels.Channel<byte[]> _bytes = System.Threading.Channels.Channel.CreateUnbounded<byte[]>();
        public bool Full { get; set; }
        public bool Freed { get; private set; }

        public bool TryWrite(ReadOnlySpan<byte> bytes) => !Full && _bytes.Writer.TryWrite(bytes.ToArray());

        public async Task ReadAsync(SamplesHandler onSamples)
        {
            await foreach (var bytes in _bytes.Reader.ReadAllAsync()) onSamples(System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(bytes));
        }

        /// <summary>As if ffmpeg had crashed.</summary>
        public void End() => _bytes.Writer.TryComplete();

        public ValueTask DisposeAsync()
        {
            Freed = true;
            End();
            return ValueTask.CompletedTask;
        }
    }

    private static Task<TestServer> Start(ServerOptions? options = null) => TestServer.Start(options, analyzer: size => new Counter(size));

    private static Task AllFree(TestServer server) => Wait.Until(() => server.Listeners == 0, "every place to be free", 3);

    [Fact] // 1
    public async Task Without_an_upgrade_it_is_404_with_nothing_in_it()
    {
        await using var server = await Start();
        Assert.Equal((HttpStatusCode.NotFound, ""), await server.Get("/fft"));
    }

    [Fact] // 2
    public async Task An_unknown_format_is_refused()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server, "format=wav");
        Assert.Equal((1008, "bad format"), await client.Closed());
        Assert.Empty(client.Order);
        Assert.Equal(0, server.Listeners);
    }

    [Fact] // 2
    public async Task Another_website_is_refused_and_the_own_one_is_not()
    {
        await using var server = await Start(TestServer.Options with { CorsOrigins = ["https://app.example"] });
        const string host = "visualization-playground.space";
        using var other = await FftClient.Connect(server, "", "https://evil.example", host);
        Assert.Equal((1008, "origin not allowed"), await other.Closed());
        foreach (var origin in new[] { $"https://{host}", "https://app.example", null })
        {
            using var client = await FftClient.Connect(server, "", origin, host);
            await Wait.Until(() => client.Texts.Count == 1, "the config message");
        }
    }

    [Theory] // 2
    [InlineData(null, "example.com", true)]
    [InlineData("https://visualization-playground.space", "visualization-playground.space", true)]
    [InlineData("http://localhost:5173", "localhost:5173", true)]
    [InlineData("http://LOCALHOST:5173", "localhost:3000", true)]
    [InlineData("http://[::1]:5173", "[::1]:3000", true)]
    [InlineData("https://app.example", "api.example", true)]
    [InlineData("https://app.example/", "api.example", true)]
    [InlineData("https://evil.example", "visualization-playground.space", false)]
    [InlineData("https://visualization-playground.space.evil.example", "visualization-playground.space", false)]
    [InlineData("not a url", "x", false)]
    [InlineData("null", "x", false)]
    public void Who_may_connect(string? origin, string host, bool allowed) =>
        Assert.Equal(allowed, FftEndpoint.IsOriginAllowed(origin, new HostString(host), ["https://app.example"]));

    [Fact] // 2, 15
    public async Task Above_the_limit_a_client_is_refused_and_the_others_go_on()
    {
        await using var server = await Start(TestServer.WithLimits(l => l with { MaxConnections = 2 }));
        using var a = await FftClient.Connect(server);
        using var b = await FftClient.Connect(server);
        await Wait.Until(() => server.Listeners == 2, "two listeners");
        using var c = await FftClient.Connect(server);
        Assert.Equal((1013, "too many connections"), await c.Closed());
        await a.Send(Hop);
        await a.WaitFor(1);
        await b.Close();
        await Wait.Until(() => server.Listeners == 1, "a free place");
        using var d = await FftClient.Connect(server);
        await d.Send(Hop);
        await d.WaitFor(1);
    }

    [Theory] // 3
    [InlineData("", "pcm")]
    [InlineData("format=pcm", "pcm")]
    [InlineData("format=encoded", "encoded")]
    public async Task The_first_message_is_the_config(string query, string format)
    {
        await using var server = await TestServer.Start(analyzer: size => new Counter(size), decoder: () => new PassThrough());
        using var client = await FftClient.Connect(server, query);
        await Wait.Until(() => client.Texts.Count == 1, "the config message");
        Assert.Equal(
            $$"""{"type":"config","sampleRate":22050,"fftSize":512,"hopSize":256,"bins":257,"frameBytes":1028,"format":"{{format}}","window":"hann","magnitude":"raw"}""",
            client.Texts[0].ToJsonString());
    }

    [Fact] // 5
    public async Task Text_is_ignored_and_is_no_sign_of_sound()
    {
        await using var server = await Start(TestServer.WithLimits(l => l with { IdleTimeoutMs = 600 }));
        using var client = await FftClient.Connect(server);
        var watch = Stopwatch.StartNew();
        for (var i = 0; i < 4; i++)
        {
            await client.Send(Encoding.UTF8.GetBytes("""{"type":"hello"}"""), WebSocketMessageType.Text);
            await Task.Delay(100);
        }
        Assert.Equal((1000, "idle"), await client.Closed());
        Assert.InRange(watch.ElapsedMilliseconds, 500, 950);
        Assert.Equal(["config"], client.Order);
    }

    [Fact] // 6
    public async Task Every_hop_gives_a_spectrum_in_order_however_the_sound_is_cut()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server);
        for (var i = 0; i < 5; i++) await client.Send(Hop);
        await client.Send(new float[256 * 4 + 100]);
        await client.Send(new float[156]);
        await client.WaitFor(10);
        Assert.All(client.Spectra, s => Assert.Equal(257, s.Length));
        Assert.Equal(Enumerable.Range(0, 10).Select(i => (float)i), client.Spectra.Select(s => s[0]));
        Assert.Equal("config", client.Order[0]);
    }

    [Fact] // 7
    public async Task Encoded_sound_goes_through_the_decoder()
    {
        var decoder = new PassThrough();
        await using var server = await TestServer.Start(analyzer: size => new Counter(size), decoder: () => decoder);
        using var client = await FftClient.Connect(server, "format=encoded");
        for (var i = 0; i < 3; i++) await client.Send(Hop);
        await client.WaitFor(3);
        await client.Close();
        await AllFree(server);
        Assert.True(decoder.Freed);
    }

    [Fact] // 7
    public void The_command_line_of_ffmpeg() => Assert.Equal(
        "-loglevel error -fflags nobuffer -i pipe:0 -f f32le -ac 1 -ar 22050 -flush_packets 1 pipe:1",
        string.Join(' ', FfmpegDecoder.Arguments(TestServer.Options.Media)));

    [Fact] // 9
    public async Task Sound_the_decoder_cannot_take_is_dropped_and_reported()
    {
        await using var server = await TestServer.Start(analyzer: size => new Counter(size), decoder: () => new PassThrough { Full = true });
        using var client = await FftClient.Connect(server, "format=encoded");
        await client.Send(new byte[1234]);
        await Wait.Until(() => client.Texts.Count == 2, "a drop notice");
        Assert.Equal("""{"type":"drop","where":"input","bytes":1234}""", client.Texts[1].ToJsonString());
    }

    [Fact] // 10
    public async Task A_client_that_closes_gets_1000()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server);
        await client.Send(Hop);
        await client.WaitFor(1);
        var (code, reason) = await client.Close();
        Assert.Equal((1000, ""), (code, reason ?? ""));
        await AllFree(server);
    }

    [Fact] // 10
    public async Task Half_a_sample_is_1007()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server);
        await client.Send(new byte[2047]);
        Assert.Equal((1007, "pcm length"), await client.Closed());
        await AllFree(server);
    }

    [Fact] // 10
    public async Task A_message_above_the_limit_is_1009_and_one_at_the_limit_is_fine()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server);
        await client.Send(new byte[65536]);
        await client.WaitFor(64);
        await client.Send(new byte[70000]);
        Assert.Equal(1009, (await client.Closed()).Code);
        await AllFree(server);
    }

    [Fact] // 10, new: a failure in the analysis
    public async Task An_analysis_that_fails_is_1011_and_the_server_goes_on()
    {
        Counter? analyzer = null;
        await using var server = await TestServer.Start(analyzer: size => analyzer = new Counter(size, failAfter: 3));
        using var client = await FftClient.Connect(server);
        for (var i = 0; i < 4; i++) await client.Send(Hop);
        Assert.Equal((1011, "analysis stopped"), await client.Closed());
        Assert.Equal(3, client.Count);
        await AllFree(server);
        Assert.True(analyzer!.Freed);
        Assert.Contains(server.Log.Lines, line => line.StartsWith("Error") && line.Contains("broken on purpose"));
        Assert.Equal(HttpStatusCode.OK, (await server.Get("/health")).Status);
    }

    [Fact] // 10
    public async Task A_decoder_that_ends_is_1011()
    {
        var decoder = new PassThrough();
        await using var server = await TestServer.Start(analyzer: size => new Counter(size), decoder: () => decoder);
        using var client = await FftClient.Connect(server, "format=encoded");
        decoder.End();
        Assert.Equal((1011, "analysis stopped"), await client.Closed());
    }

    [Fact] // 7, 16
    public async Task Without_ffmpeg_a_client_gets_the_config_and_then_1011()
    {
        var options = TestServer.Options with { Media = TestServer.Options.Media with { Ffmpeg = TestServer.Options.Media.Ffmpeg with { Program = "no-such-ffmpeg" } } };
        await using var server = await Start(options);
        using var client = await FftClient.Connect(server, "format=encoded");
        Assert.Equal((1011, "analysis stopped"), await client.Closed());
        Assert.Equal(["config"], client.Order);
    }

    [Fact] // 11, 12
    public async Task Sound_restarts_the_idle_timer()
    {
        await using var server = await Start(TestServer.WithLimits(l => l with { IdleTimeoutMs = 500 }));
        using var client = await FftClient.Connect(server);
        var watch = Stopwatch.StartNew();
        for (var i = 0; i < 4; i++)
        {
            await client.Send(Hop);
            await Task.Delay(200);
        }
        Assert.Equal((1000, "idle"), await client.Closed());
        Assert.True(watch.ElapsedMilliseconds >= 1050, $"{watch.ElapsedMilliseconds} ms");
        await AllFree(server);
    }

    [Fact] // 13
    public async Task When_the_server_stops_everybody_gets_1001_within_5_seconds()
    {
        await using var server = await Start();
        var clients = await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => FftClient.Connect(server)));
        await Wait.Until(() => clients.All(c => c.Texts.Count == 1), "three config messages");
        var watch = Stopwatch.StartNew();
        await server.Stop();
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5), $"{watch.Elapsed}");
        foreach (var client in clients)
        {
            Assert.Equal((1001, "server shutting down"), await client.Closed());
            client.Dispose();
        }
    }

    [Fact] // 15
    public async Task A_client_that_vanishes_frees_its_place()
    {
        await using var server = await Start();
        using var client = await FftClient.Connect(server);
        await client.Send(Hop);
        await client.WaitFor(1);
        client.Vanish();
        await AllFree(server);
        Assert.DoesNotContain(server.Log.Lines, line => line.StartsWith("Error"));
    }

    [Fact] // 11: a client that never answers a close does not keep its place
    public async Task A_client_that_does_not_answer_is_cut_off()
    {
        await using var server = await Start(TestServer.WithLimits(l => l with { IdleTimeoutMs = 200 }));
        using var silent = new System.Net.Sockets.TcpClient();
        await silent.ConnectAsync(IPAddress.Loopback, server.Address.Port);
        await silent.GetStream().WriteAsync(Encoding.ASCII.GetBytes($"GET /fft HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {Convert.ToBase64String(new byte[16])}\r\n\r\n"));
        await Wait.Until(() => server.Listeners == 1, "the listener");
        await AllFree(server);
    }

    [Fact] // 16
    public async Task Without_FFTW_the_server_runs_and_says_so()
    {
        await using var server = await TestServer.Start(analyzer: _ => throw new DllNotFoundException("no FFTW here."));
        Assert.Contains(server.Log.Lines, line => line.StartsWith("Error") && line.Contains("no FFTW here.") && line.Contains("libfftw3-single3"));
        using var client = await FftClient.Connect(server);
        Assert.Equal((1011, "analysis stopped"), await client.Closed());
        Assert.Equal(["config"], client.Order);
        Assert.Equal(HttpStatusCode.OK, (await server.Get("/health")).Status);
    }
}
