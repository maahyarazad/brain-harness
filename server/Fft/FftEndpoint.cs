using System.Net.WebSockets;
using BrainHarness.Audio;

namespace BrainHarness.Server.Fft;

/// <summary>/fft: sound in, spectra out. Who may connect, and how many (server-fft.md § Opening).</summary>
internal sealed class FftEndpoint(
    ServerOptions options,
    Func<int, ISpectrumAnalyzer> createAnalyzer,
    Func<IAudioDecoder> createDecoder,
    IHostApplicationLifetime lifetime,
    ILogger<FftEndpoint> logger)
{
    private int _running;

    /// <summary>Connections that hold a place now.</summary>
    public int Running => Volatile.Read(ref _running);

    public async Task Handle(HttpContext context)
    {
        if (!context.WebSockets.IsWebSocketRequest)
        {
            context.Response.StatusCode = 404;
            return;
        }
        var format = context.Request.Query["format"] is { Count: > 0 } formats ? formats[0] : "pcm";
        var allowed = IsOriginAllowed(context.Request.Headers.Origin.FirstOrDefault(), context.Request.Host, options.CorsOrigins);
        using var socket = await context.WebSockets.AcceptWebSocketAsync();

        // Refused only after accepting: the close code tells the page why
        if (format is not ("pcm" or "encoded"))
        {
            await Refuse(socket, WebSocketCloseStatus.PolicyViolation, "bad format");
            return;
        }
        if (!allowed)
        {
            await Refuse(socket, WebSocketCloseStatus.PolicyViolation, "origin not allowed");
            return;
        }
        if (Interlocked.Increment(ref _running) > options.Media.Limits.MaxConnections)
        {
            Interlocked.Decrement(ref _running);
            await Refuse(socket, (WebSocketCloseStatus)1013, "too many connections");
            return;
        }
        try
        {
            await new FftSession(socket, options.Media, createAnalyzer, format == "encoded" ? createDecoder : null, logger).RunAsync(lifetime.ApplicationStopping);
        }
        finally
        {
            Interlocked.Decrement(ref _running);
        }
    }

    /// <summary>
    /// Not a login: it stops other websites from using a visitor's browser to take the places. Programs send no Origin.
    /// </summary>
    internal static bool IsOriginAllowed(string? origin, HostString host, IReadOnlyList<string> allowed)
    {
        if (string.IsNullOrEmpty(origin)) return true;
        if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)) return false;
        if (host.HasValue && string.Equals(uri.Host.Trim('[', ']'), host.Host.Trim('[', ']'), StringComparison.OrdinalIgnoreCase)) return true;
        return allowed.Contains(origin.TrimEnd('/'));
    }

    private static async Task Refuse(WebSocket socket, WebSocketCloseStatus code, string reason)
    {
        try
        {
            await socket.CloseOutputAsync(code, reason, CancellationToken.None);
            using var patience = new CancellationTokenSource(TimeSpan.FromSeconds(1));
            var rest = new byte[1024];
            while ((await socket.ReceiveAsync(rest, patience.Token)).MessageType != WebSocketMessageType.Close)
            {
            }
        }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException or IOException)
        {
            socket.Abort();
        }
    }
}
