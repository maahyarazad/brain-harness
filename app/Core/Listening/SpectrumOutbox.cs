using System.Buffers.Text;
using System.Runtime.InteropServices;

namespace BrainHarness.App.Listening;

/// <param name="First">Number of the first spectrum; the others follow without a gap.</param>
/// <param name="Hops">Analysed so far.</param>
/// <param name="At">When the last sample of the last spectrum was captured, in milliseconds since 1970.</param>
/// <param name="Data">The values in base64url.</param>
public sealed record SpectrumBatch(long First, int Count, long Hops, double At, string Data);

/// <summary>
/// Hands spectra to the page, one message at a time: what arrives meanwhile goes together in the next one. When too many
/// wait, the oldest are dropped, which the page sees as a gap in the numbers.
/// </summary>
/// <param name="send">Its task ends when the page's thread has taken the message.</param>
public sealed class SpectrumOutbox(int bins, Func<SpectrumBatch, Task> send)
{
    /// <summary>One second of sound.</summary>
    public const int MaxWaiting = 86;

    private readonly Lock _gate = new();
    private readonly float[] _values = new float[MaxWaiting * bins]; // a ring of MaxWaiting places
    private int _oldest;
    private int _count;
    private long _next; // the number after the newest
    private double _at; // of the newest
    private bool _sending;
    private bool _closed;

    /// <summary>Takes a copy. The numbers must follow each other.</summary>
    public void Add(long index, ReadOnlySpan<float> magnitudes, double at)
    {
        lock (_gate)
        {
            if (_closed) return;
            if (_count == MaxWaiting)
            {
                _oldest = (_oldest + 1) % MaxWaiting;
                _count--;
            }
            magnitudes.CopyTo(Place(_count++));
            _next = index + 1;
            _at = at;
            if (_sending) return;
            _sending = true;
        }
        _ = SendAllAsync();
    }

    /// <summary>Drops what waits, and takes nothing more.</summary>
    public void Close()
    {
        lock (_gate)
        {
            _closed = true;
            _count = 0;
        }
    }

    private Span<float> Place(int i) => _values.AsSpan((_oldest + i) % MaxWaiting * bins, bins);

    private async Task SendAllAsync()
    {
        while (Take() is { } batch)
        {
            try
            {
                await send(batch).ConfigureAwait(false);
            }
            catch
            {
                // The page is gone or could not take it; the next one may arrive
            }
        }
    }

    private SpectrumBatch? Take()
    {
        lock (_gate)
        {
            if (_count == 0)
            {
                _sending = false;
                return null;
            }
            var values = new float[_count * bins];
            for (var i = 0; i < _count; i++) Place(i).CopyTo(values.AsSpan(i * bins));
            var batch = new SpectrumBatch(_next - _count, _count, _next, _at, Base64Url.EncodeToString(MemoryMarshal.AsBytes(values.AsSpan())));
            _count = 0;
            return batch;
        }
    }
}
