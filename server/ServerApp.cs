using BrainHarness.Audio;
using BrainHarness.Server.Api;
using BrainHarness.Server.Chat;
using BrainHarness.Server.Claude;
using BrainHarness.Server.Fft;
using BrainHarness.Server.Mcp;
using BrainHarness.Server.Site;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.Logging.Console;

namespace BrainHarness.Server;

/// <summary>What the server uses from outside. Tests put stand-ins here.</summary>
internal sealed record ServerParts
{
    public required IClaudeClient Claude { get; init; }
    public required Func<IAudioDecoder> CreateDecoder { get; init; }
    public Func<int, ISpectrumAnalyzer> CreateAnalyzer { get; init; } = Analyzers.Create;
    public TimeProvider Time { get; init; } = TimeProvider.System;
    /// <summary>An assembly with more tools.</summary>
    public System.Reflection.Assembly? MoreTools { get; init; }

    public static ServerParts Real(ServerOptions options) => new()
    {
        Claude = new ClaudeClient(options.ApiKey),
        CreateDecoder = () => new FfmpegDecoder(options.Media),
    };
}

/// <summary>Puts the server together, without starting it.</summary>
internal static class ServerApp
{
    public static WebApplication Build(ServerOptions options, ServerParts parts, Action<ILoggingBuilder>? logging = null)
    {
        // Empty: no appsettings files and no ASPNETCORE_ variables. Every setting is in ServerOptions.
        var builder = WebApplication.CreateEmptyBuilder(new WebApplicationOptions { ApplicationName = "BrainHarness.Server" });
        builder.WebHost.UseKestrelCore().ConfigureKestrel(kestrel =>
        {
            kestrel.AddServerHeader = false;
            kestrel.Limits.MaxRequestBodySize = RequestChecks.MaxBody;
        });
        // nginx logs the requests; here only what we have to say, one line each
        builder.Logging.AddFilter("Microsoft", LogLevel.Warning).AddFilter("System", LogLevel.Warning).AddFilter("ModelContextProtocol", LogLevel.Warning);
        (logging ?? (log => log.AddSimpleConsole(console =>
        {
            console.SingleLine = true;
            console.ColorBehavior = LoggerColorBehavior.Disabled;
        })))(builder.Logging);

        var services = builder.Services;
        services.Configure<HostOptions>(host => host.ShutdownTimeout = TimeSpan.FromSeconds(5));
        services.AddRoutingCore();
        services.AddCors();
        services.AddSingleton(options);
        services.AddSingleton(parts.Claude);
        services.AddSingleton(parts.Time);
        services.AddSingleton(parts.CreateAnalyzer);
        services.AddSingleton(parts.CreateDecoder);
        services.AddSingleton<ClaudeText>();
        services.AddSingleton<ChatRunner>();
        services.AddSingleton<FftEndpoint>();
        services.AddMcp(parts.MoreTools);

        var app = builder.Build();
        app.Urls.Add($"http://{(options.Host.Contains(':') ? $"[{options.Host}]" : options.Host)}:{options.Port}");
        app.UseApiErrors();
        app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.Zero }); // no pings, as the page expects
        app.UseRouting();
        if (options.CorsOrigins.Count > 0)
            app.UseCors(cors => cors.WithOrigins([.. options.CorsOrigins]).WithMethods("GET", "HEAD", "POST").AllowAnyHeader());

        app.MapMethods("/health", ["GET", "HEAD"], context => Json.Write(context, 200, new System.Text.Json.Nodes.JsonObject { ["status"] = "ok" }));
        app.MapMcpServer();
        app.MapApi();
        app.MapGet("/fft", app.Services.GetRequiredService<FftEndpoint>().Handle);
        app.MapSite(options);

        app.Lifetime.ApplicationStarted.Register(() => SayHello(app, options, parts));
        return app;
    }

    private static void SayHello(WebApplication app, ServerOptions options, ServerParts parts)
    {
        app.Logger.LogInformation("Brain Harness ready at {Address} (MCP: /mcp)", string.Join(", ", app.Urls));
        if (!parts.Claude.HasKey)
            app.Logger.LogWarning("ANTHROPIC_API_KEY is not set: chat and the tools that ask Claude will return an error. Add it to server/.env.");
        try
        {
            parts.CreateAnalyzer(options.Media.Fft.Size).Dispose();
        }
        catch (Exception e)
        {
            app.Logger.LogError("/fft connections will close with \"analysis stopped\": {Reason} On Ubuntu: sudo apt-get install libfftw3-single3", e.Message);
        }
    }
}
