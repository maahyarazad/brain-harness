using System.Net;
using System.Text;
using BrainHarness.Audio;
using BrainHarness.Server.Claude;
using BrainHarness.Server.Fft;
using BrainHarness.Tests;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace BrainHarness.Server.Tests.Helpers;

/// <summary>The real server on a free port, with stand-ins for what it uses from outside.</summary>
internal sealed class TestServer : IAsyncDisposable
{
    private static readonly HttpClient Http = new(new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false });
    private readonly WebApplication _app;

    private TestServer(WebApplication app, ListLogger log)
    {
        _app = app;
        Log = log;
        Address = new Uri(app.Urls.Single());
    }

    public Uri Address { get; }
    public ListLogger Log { get; }
    public int Listeners => _app.Services.GetRequiredService<FftEndpoint>().Running;

    /// <summary>The settings of server/media.config.jsonc, the stand-in website and no key.</summary>
    public static ServerOptions Options { get; } = new()
    {
        Port = 0,
        WebRoot = Repository.File("tests/Server.Tests/Site"),
        PublicDir = Repository.File("server/public"),
        Media = MediaSettings.Load(Repository.File("server/media.config.jsonc")),
    };

    public static ServerOptions WithLimits(Func<LimitSettings, LimitSettings> change) =>
        Options with { Media = Options.Media with { Limits = change(Options.Media.Limits) } };

    public static async Task<TestServer> Start(
        ServerOptions? options = null,
        IClaudeClient? claude = null,
        TimeProvider? time = null,
        Func<int, ISpectrumAnalyzer>? analyzer = null,
        Func<IAudioDecoder>? decoder = null,
        System.Reflection.Assembly? moreTools = null)
    {
        options ??= Options;
        var log = new ListLogger();
        var app = ServerApp.Build(options, new ServerParts
        {
            Claude = claude ?? new ClaudeClient(null),
            CreateDecoder = decoder ?? (() => new FfmpegDecoder(options.Media)),
            CreateAnalyzer = analyzer ?? (size => new ManagedAnalyzer(size)),
            Time = time ?? new FixedTime(),
            MoreTools = moreTools,
        }, logging => logging.AddProvider(log));
        await app.StartAsync();
        return new TestServer(app, log);
    }

    public async Task<HttpResponseMessage> Send(string method, string path, string? body = null, string? contentType = "application/json", params (string Name, string Value)[] headers)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), new Uri(Address, path));
        if (body is not null)
        {
            request.Content = new ByteArrayContent(Encoding.UTF8.GetBytes(body));
            if (contentType is not null) request.Content.Headers.TryAddWithoutValidation("content-type", contentType);
        }
        foreach (var (name, value) in headers)
            if (!request.Headers.TryAddWithoutValidation(name, value)) request.Content?.Headers.TryAddWithoutValidation(name, value);
        return await Http.SendAsync(request);
    }

    public async Task<(HttpStatusCode Status, string Body)> Get(string path)
    {
        using var response = await Send("GET", path);
        return (response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    public Task Stop() => _app.StopAsync();

    public ValueTask DisposeAsync() => _app.DisposeAsync();
}

/// <summary>The moment of the recording.</summary>
internal sealed class FixedTime : TimeProvider
{
    public static readonly DateTimeOffset Now = new(2026, 12, 29, 17, 17, 20, TimeSpan.Zero);

    public override DateTimeOffset GetUtcNow() => Now;
}

/// <summary>Keeps what the server logs.</summary>
internal sealed class ListLogger : ILoggerProvider, ILogger
{
    private readonly List<string> _lines = [];

    public IReadOnlyList<string> Lines
    {
        get
        {
            lock (_lines) return [.. _lines];
        }
    }

    public ILogger CreateLogger(string categoryName) => this;
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    public bool IsEnabled(LogLevel logLevel) => true;

    public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error, Func<TState, Exception?, string> format)
    {
        lock (_lines) _lines.Add($"{level}: {format(state, error)} {error}");
    }

    public void Dispose()
    {
    }
}
