namespace BrainHarness.App.Listening;

/// <summary>
/// Hands sound from the system's sound thread to the app's own (research R30). One thread writes and one reads. Writing
/// never waits, locks or asks for memory, because the system's thread has only a few milliseconds and must not stand still:
/// when the reader is too slow, the new block is dropped and counted.
/// </summary>
/// <param name="samples">Room for this many samples, of all channels together.</param>
/// <param name="blocks">Room for this many blocks.</param>
public sealed class SampleRing(int samples, int blocks)
{
    private readonly float[] _samples = new float[samples];
    private readonly Header[] _headers = new Header[blocks];

    // Each number only grows, and only one side writes it. What a side writes before such a number, the other side sees
    // once it sees the number.
    private long _written; // blocks, by the writer
    private long _read; // blocks, by the reader
    private long _freed; // samples, by the reader
    private long _dropped; // blocks, by the writer

    // The writer's own
    private long _used; // samples, with those left out at the end of the memory
    private long _start; // of the block that is being written, counted like _used
    private int _count;

    /// <summary>Blocks that found no room.</summary>
    public long Dropped => Volatile.Read(ref _dropped);

    /// <summary>
    /// For the writer: room for one block, in one piece, to be filled and then committed. Empty when there is none, or
    /// when <paramref name="count"/> is 0; then nothing is committed.
    /// </summary>
    public Span<float> Begin(int count)
    {
        _count = 0;
        if (count <= 0) return default;
        // A block is never cut: what is left at the end of the memory is left out when it is too short
        var place = (int)(_used % _samples.Length);
        var start = place + (long)count > _samples.Length ? _used + _samples.Length - place : _used;
        var waiting = _written - Volatile.Read(ref _read);
        // With nothing waiting all of the memory is free, also what was left out just now
        var fits = waiting == 0 ? count <= _samples.Length : waiting < _headers.Length && start + count - Volatile.Read(ref _freed) <= _samples.Length;
        if (!fits)
        {
            Volatile.Write(ref _dropped, _dropped + 1);
            return default;
        }
        _start = start;
        _count = count;
        return _samples.AsSpan((int)(start % _samples.Length), count);
    }

    /// <summary>For the writer: the block is filled, and the reader may have it.</summary>
    /// <param name="channels">They lie one after the other in the block: first all samples of the first channel.</param>
    /// <param name="lastSampleAt">When its last sample was captured, in milliseconds since 1970.</param>
    public void Commit(int channels, int sampleRate, double lastSampleAt)
    {
        if (_count == 0) return;
        _headers[_written % _headers.Length] = new(_start, _count, channels, sampleRate, lastSampleAt);
        _used = _start + _count;
        _count = 0;
        Volatile.Write(ref _written, _written + 1);
    }

    /// <summary>For the reader: the oldest block, until it is released.</summary>
    public bool TryRead(out Block block)
    {
        if (_read == Volatile.Read(ref _written))
        {
            block = default;
            return false;
        }
        var header = _headers[_read % _headers.Length];
        block = new(_samples.AsSpan((int)(header.Start % _samples.Length), header.Count), header.Channels, header.SampleRate, header.LastSampleAt);
        return true;
    }

    /// <summary>For the reader: the block of <see cref="TryRead"/> is not needed any more.</summary>
    public void Release()
    {
        var header = _headers[_read % _headers.Length];
        Volatile.Write(ref _freed, header.Start + header.Count);
        Volatile.Write(ref _read, _read + 1);
    }

    private readonly record struct Header(long Start, int Count, int Channels, int SampleRate, double LastSampleAt);

    /// <param name="samples">Only valid until <see cref="Release"/>.</param>
    public readonly ref struct Block(ReadOnlySpan<float> samples, int channels, int sampleRate, double lastSampleAt)
    {
        public ReadOnlySpan<float> Samples { get; } = samples;
        public int Channels { get; } = channels;
        public int SampleRate { get; } = sampleRate;
        public double LastSampleAt { get; } = lastSampleAt;
    }
}
