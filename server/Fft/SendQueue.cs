using System.Net.WebSockets;
using System.Runtime.InteropServices;

namespace BrainHarness.Server.Fft;

/// <summary>What the sending loop does next: send a message, or close with a code.</summary>
internal readonly record struct Outgoing(byte[] Bytes, WebSocketMessageType Type, WebSocketCloseStatus Code = default, string Reason = "")
{
    public bool IsClose => Type == WebSocketMessageType.Close;
}

/// <summary>
/// Everything that goes to one client passes here, in order, and one loop sends it. Spectra are skipped while too much
/// waits; the client hears how many just before the next one that is sent. A close request ends the queue.
/// </summary>
internal sealed class SendQueue(int maxBufferedBytes)
{
    private readonly Lock _lock = new();
    private readonly Queue<Outgoing> _waiting = new();
    private readonly SemaphoreSlim _available = new(0);
    private long _waitingBytes; // including the message being sent
    private long _skipped;
    private bool _closed;

    /// <summary>False after a close request.</summary>
    public bool IsOpen
    {
        get
        {
            lock (_lock) return !_closed;
        }
    }

    public void Text(byte[] message)
    {
        lock (_lock)
            if (!_closed) Add(new Outgoing(message, WebSocketMessageType.Text));
    }

    /// <summary>Little-endian float32, as every system this server runs on has them in memory.</summary>
    public void Spectrum(ReadOnlySpan<float> magnitudes)
    {
        lock (_lock)
        {
            if (_closed) return;
            if (_waitingBytes > maxBufferedBytes)
            {
                _skipped++;
                return;
            }
            if (_skipped > 0)
            {
                Add(new Outgoing(FftMessages.OutputDropped(_skipped), WebSocketMessageType.Text));
                _skipped = 0;
            }
            Add(new Outgoing(MemoryMarshal.AsBytes(magnitudes).ToArray(), WebSocketMessageType.Binary));
        }
    }

    /// <summary>The first request counts; later ones and later messages are ignored.</summary>
    /// <param name="discard">Forget what still waits, because nobody reads it any more.</param>
    /// <returns>True for the first request.</returns>
    public bool Close(WebSocketCloseStatus code, string reason, bool discard = false)
    {
        lock (_lock)
        {
            if (_closed) return false;
            _closed = true;
            if (discard) _waiting.Clear();
            Add(new Outgoing([], WebSocketMessageType.Close, code, reason));
            return true;
        }
    }

    /// <summary>The next thing to do. Call <see cref="Sent"/> when it is done.</summary>
    public async Task<Outgoing> NextAsync()
    {
        while (true)
        {
            await _available.WaitAsync();
            lock (_lock)
                if (_waiting.TryDequeue(out var next)) return next; // empty after a discard
        }
    }

    public void Sent(Outgoing message)
    {
        lock (_lock) _waitingBytes -= message.Bytes.Length;
    }

    private void Add(Outgoing message)
    {
        _waiting.Enqueue(message);
        _waitingBytes += message.Bytes.Length;
        _available.Release();
    }
}
