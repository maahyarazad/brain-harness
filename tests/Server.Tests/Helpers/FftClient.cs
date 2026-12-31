using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;

namespace BrainHarness.Server.Tests.Helpers;

/// <summary>A listener on /fft that keeps what it receives.</summary>
internal sealed class FftClient : IDisposable
{
    private readonly ClientWebSocket _socket = new();
    private readonly List<string> _order = [];
    private readonly List<JsonNode> _texts = [];
    private readonly List<float[]> _spectra = [];
    private Task _reading = Task.CompletedTask;
    private long _count;

    /// <summary>False: spectra are only counted, for long runs.</summary>
    public bool Keep { get; init; } = true;
    public long Count => Volatile.Read(ref _count);
    public IReadOnlyList<JsonNode> Texts => Copy(_texts);
    public IReadOnlyList<float[]> Spectra => Copy(_spectra);
    public IReadOnlyList<string> Order => Copy(_order);

    public static async Task<FftClient> Connect(TestServer server, string query = "", string? origin = null, string? host = null, bool keep = true)
    {
        var client = new FftClient { Keep = keep };
        if (origin is not null) client._socket.Options.SetRequestHeader("Origin", origin);
        if (host is not null) client._socket.Options.SetRequestHeader("Host", host);
        await client._socket.ConnectAsync(new UriBuilder(server.Address) { Scheme = "ws", Path = "/fft", Query = query }.Uri, default);
        client._reading = client.Read();
        return client;
    }

    public Task Send(ReadOnlyMemory<byte> bytes, WebSocketMessageType type = WebSocketMessageType.Binary) => _socket.SendAsync(bytes, type, true, default).AsTask();

    public Task Send(ReadOnlySpan<float> samples) => Send(MemoryMarshal.AsBytes(samples).ToArray());

    /// <summary>Sends sound in pieces of one hop, at <paramref name="speed"/> times real time.</summary>
    public async Task Stream(float[] samples, double speed = 1)
    {
        var start = System.Diagnostics.Stopwatch.StartNew();
        for (var i = 0; i < samples.Length; i += 256)
        {
            await Send(samples.AsSpan(i, Math.Min(256, samples.Length - i)));
            var early = TimeSpan.FromSeconds((i + 256) / 22050.0 / speed) - start.Elapsed;
            if (early > TimeSpan.Zero) await Task.Delay(early);
        }
    }

    /// <summary>Waits for the server to close, answers, and returns code and reason.</summary>
    public async Task<(int Code, string? Reason)> Closed()
    {
        await _reading.WaitAsync(TimeSpan.FromSeconds(10));
        return ((int?)_socket.CloseStatus ?? 0, _socket.CloseStatusDescription);
    }

    /// <summary>Closes politely and returns the server's answer.</summary>
    public async Task<(int Code, string? Reason)> Close()
    {
        await _socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "done", default);
        return await Closed();
    }

    /// <summary>Vanishes without a goodbye.</summary>
    public void Vanish() => _socket.Abort();

    public Task WaitFor(long spectra) => Wait.Until(() => Count >= spectra, $"{spectra} spectra (got {Count})");

    public void Dispose() => _socket.Dispose();

    private async Task Read()
    {
        var buffer = new byte[1 << 17];
        try
        {
            while (true)
            {
                var length = 0;
                ValueWebSocketReceiveResult part;
                do
                {
                    part = await _socket.ReceiveAsync(buffer.AsMemory(length), default);
                    length += part.Count;
                }
                while (!part.EndOfMessage);
                if (part.MessageType == WebSocketMessageType.Close)
                {
                    if (_socket.State == WebSocketState.CloseReceived) await _socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "", default);
                    return;
                }
                Take(part.MessageType, buffer.AsSpan(0, length));
            }
        }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException or ObjectDisposedException)
        {
            // Vanished
        }
    }

    private void Take(WebSocketMessageType type, ReadOnlySpan<byte> bytes)
    {
        lock (_order)
        {
            if (type == WebSocketMessageType.Text)
            {
                var message = JsonNode.Parse(bytes)!;
                _texts.Add(message);
                _order.Add((string)message["type"]!);
                return;
            }
            if (Keep)
            {
                _spectra.Add(MemoryMarshal.Cast<byte, float>(bytes).ToArray());
                _order.Add("spectrum");
            }
            Interlocked.Increment(ref _count);
        }
    }

    private IReadOnlyList<T> Copy<T>(List<T> list)
    {
        lock (_order) return [.. list];
    }
}

internal static class Wait
{
    public static async Task Until(Func<bool> check, string what, double seconds = 5)
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (!check())
        {
            if (watch.Elapsed.TotalSeconds > seconds) throw new TimeoutException($"Waited {seconds} s for {what}");
            await Task.Delay(10);
        }
    }
}
