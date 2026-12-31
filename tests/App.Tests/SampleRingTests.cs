using BrainHarness.App.Listening;
using Xunit;

namespace BrainHarness.App.Tests;

/// <summary>What the system's sound thread writes and the app's own thread reads (specs/008-csharp-maui/research.md R30).</summary>
public class SampleRingTests
{
    private static bool Write(SampleRing ring, float first, int count, int channels = 1, int rate = 48000, double at = 0)
    {
        var space = ring.Begin(count);
        if (space.IsEmpty) return false;
        for (var i = 0; i < space.Length; i++) space[i] = first + i;
        ring.Commit(channels, rate, at);
        return true;
    }

    private static float[] Read(SampleRing ring)
    {
        Assert.True(ring.TryRead(out var block));
        var samples = block.Samples.ToArray();
        ring.Release();
        return samples;
    }

    [Fact]
    public void Blocks_come_out_in_order_with_what_belongs_to_them()
    {
        var ring = new SampleRing(100, 4);
        Assert.False(ring.TryRead(out _));
        Assert.True(Write(ring, 1, 3, channels: 1, rate: 44100, at: 10.5));
        Assert.True(Write(ring, 11, 4, channels: 2, rate: 48000, at: 20.5));

        Assert.True(ring.TryRead(out var block));
        Assert.Equal([1f, 2f, 3f], block.Samples.ToArray());
        Assert.Equal((1, 44100, 10.5), (block.Channels, block.SampleRate, block.LastSampleAt));
        Assert.True(ring.TryRead(out block)); // the same one until it is released
        Assert.Equal(1f, block.Samples[0]);
        ring.Release();

        Assert.True(ring.TryRead(out block));
        Assert.Equal([11f, 12f, 13f, 14f], block.Samples.ToArray());
        Assert.Equal((2, 48000, 20.5), (block.Channels, block.SampleRate, block.LastSampleAt));
        ring.Release();
        Assert.False(ring.TryRead(out _));
        Assert.Equal(0, ring.Dropped);
    }

    [Fact]
    public void A_block_is_never_cut_at_the_end_of_the_memory()
    {
        var ring = new SampleRing(10, 8);
        var next = 0f;
        for (var round = 0; round < 100; round++)
        {
            var count = 1 + round % 5;
            Assert.True(Write(ring, next, count), $"round {round}");
            Assert.Equal(Enumerable.Range(0, count).Select(i => next + i), Read(ring));
            next += count;
        }
        Assert.Equal(0, ring.Dropped);
    }

    [Fact]
    public void When_it_is_full_the_new_block_is_dropped_and_counted()
    {
        var ring = new SampleRing(10, 8);
        Assert.True(Write(ring, 1, 6));
        Assert.False(Write(ring, 100, 5)); // no room for the samples
        Assert.True(Write(ring, 7, 4));
        Assert.False(Write(ring, 100, 1));
        Assert.Equal(2, ring.Dropped);
        Assert.Equal([1f, 2f, 3f, 4f, 5f, 6f], Read(ring));
        Assert.True(Write(ring, 11, 6)); // the room is there again
        Assert.Equal([7f, 8f, 9f, 10f], Read(ring));
        Assert.Equal([11f, 12f, 13f, 14f, 15f, 16f], Read(ring));

        var few = new SampleRing(100, 2);
        Assert.True(Write(few, 1, 1));
        Assert.True(Write(few, 2, 1));
        Assert.False(Write(few, 3, 1)); // room for samples, but not for another block
        Assert.Equal(1, few.Dropped);
        Read(few);
        Assert.True(Write(few, 4, 1));
        Assert.Equal([2f], Read(few));
        Assert.Equal([4f], Read(few));
    }

    [Fact]
    public void A_block_that_can_never_fit_is_dropped_and_an_empty_one_is_nothing()
    {
        var ring = new SampleRing(10, 2);
        Assert.False(Write(ring, 1, 11));
        Assert.Equal(1, ring.Dropped);
        Assert.False(Write(ring, 1, 0));
        Assert.Equal(1, ring.Dropped);
        Assert.True(Write(ring, 1, 10));
        Assert.Equal(10, Read(ring).Length);
    }

    [Fact]
    public void An_empty_ring_takes_every_block_that_fits_wherever_the_last_one_ended()
    {
        for (var before = 1; before <= 10; before++)
        {
            for (var count = 1; count <= 10; count++)
            {
                var ring = new SampleRing(10, 4);
                Assert.True(Write(ring, 1, before));
                Read(ring);
                Assert.True(Write(ring, 100, count), $"{count} after {before}");
                var second = Write(ring, 200, 3); // may be dropped, but must not touch the first one
                Assert.Equal(Enumerable.Range(100, count).Select(i => (float)i), Read(ring));
                if (second) Assert.Equal([200f, 201f, 202f], Read(ring));
                Assert.False(ring.TryRead(out _));
            }
        }
    }

    [Fact]
    public void Two_threads_at_once_lose_nothing_but_what_is_counted()
    {
        const int blocks = 300_000;
        var ring = new SampleRing(4096, 64);
        var done = false;
        var writer = new Thread(() =>
        {
            for (var number = 1; number <= blocks; number++)
            {
                var space = ring.Begin(1 + number % 700);
                if (space.IsEmpty)
                {
                    Thread.Yield();
                    continue;
                }
                space.Fill(number);
                ring.Commit(1, number, number * 0.5);
            }
            Volatile.Write(ref done, true);
        });
        writer.Start();
        long read = 0, last = 0;
        string? wrong = null;
        while (true)
        {
            var finished = Volatile.Read(ref done); // before looking, so that the last blocks are not missed
            if (!ring.TryRead(out var block))
            {
                if (finished) break;
                continue;
            }
            var number = block.SampleRate;
            if (number <= last || block.LastSampleAt != number * 0.5 || block.Samples.Length != 1 + number % 700 || block.Samples.ContainsAnyExcept(number))
                wrong ??= $"block {number} after {last}, {block.Samples.Length} samples";
            last = number;
            read++;
            ring.Release();
        }
        writer.Join();
        Assert.Null(wrong);
        Assert.Equal(blocks, read + ring.Dropped);
        Assert.True(read > blocks / 100, $"only {read} blocks were read");
    }

    [Fact]
    public void Writing_and_reading_need_no_new_memory()
    {
        var ring = new SampleRing(4096, 16);
        for (var i = 0; i < 100; i++) Once(ring, i); // compiled now
        var before = GC.GetAllocatedBytesForCurrentThread();
        for (var i = 0; i < 10_000; i++) Once(ring, i);
        Assert.Equal(before, GC.GetAllocatedBytesForCurrentThread());

        static void Once(SampleRing ring, int i)
        {
            var space = ring.Begin(480);
            space.Fill(i);
            ring.Commit(1, 48000, i);
            if (!ring.TryRead(out var block) || block.Samples[479] != i) throw new InvalidOperationException();
            ring.Release();
            if (ring.Begin(5000).Length != 0) throw new InvalidOperationException(); // a dropped one
        }
    }
}
