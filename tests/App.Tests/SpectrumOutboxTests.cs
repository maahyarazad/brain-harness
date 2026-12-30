using System.Buffers.Text;
using System.Runtime.InteropServices;
using BrainHarness.App.Listening;
using Xunit;

namespace BrainHarness.App.Tests;

public class SpectrumOutboxTests
{
    private readonly List<SpectrumBatch> _sent = [];
    private readonly Queue<TaskCompletionSource> _pages = [];

    /// <summary>The page takes each message only when the test says so.</summary>
    private SpectrumOutbox Slow(int bins = 3) => new(bins, batch =>
    {
        _sent.Add(batch);
        var taken = new TaskCompletionSource();
        _pages.Enqueue(taken);
        return taken.Task;
    });

    private static void Add(SpectrumOutbox outbox, long first, int count)
    {
        for (var i = first; i < first + count; i++) outbox.Add(i, [i, i + 0.5f, -i], 1000 + i);
    }

    private static float[] Values(SpectrumBatch batch) => MemoryMarshal.Cast<byte, float>(Base64Url.DecodeFromChars(batch.Data)).ToArray();

    [Fact]
    public void What_arrives_while_the_page_is_busy_goes_together()
    {
        var outbox = Slow();
        Add(outbox, 0, 4);
        Assert.Equal([new(0, 1, 1, 1000, _sent[0].Data)], _sent);
        _pages.Dequeue().SetResult();
        Assert.Equal((1L, 3, 4L, 1003.0), (_sent[1].First, _sent[1].Count, _sent[1].Hops, _sent[1].At));
        Assert.Equal([1, 1.5f, -1, 2, 2.5f, -2, 3, 3.5f, -3], Values(_sent[1]));
        Assert.DoesNotContain('=', _sent[1].Data);
        _pages.Dequeue().SetResult();
        Assert.Equal(2, _sent.Count); // nothing waits, nothing is sent
        Add(outbox, 4, 1);
        Assert.Equal(4, _sent[2].First);
    }

    [Fact]
    public void Above_86_the_oldest_are_dropped()
    {
        var outbox = Slow();
        Add(outbox, 0, 1 + 86 + 30);
        _pages.Dequeue().SetResult();
        Assert.Equal((31L, 86, 117L), (_sent[1].First, _sent[1].Count, _sent[1].Hops));
        Assert.Equal(Enumerable.Range(31, 86).Select(i => (float)i), Values(_sent[1]).Chunk(3).Select(v => v[0]));
    }

    [Fact]
    public void A_page_that_fails_does_not_stop_the_rest()
    {
        var outbox = Slow();
        Add(outbox, 0, 2);
        _pages.Dequeue().SetException(new InvalidOperationException());
        Assert.Equal(2, _sent.Count);

        var calls = 0;
        var throwing = new SpectrumOutbox(3, _ => ++calls > 0 ? throw new InvalidOperationException() : Task.CompletedTask);
        Add(throwing, 0, 3);
        Assert.Equal(3, calls);
    }

    [Fact]
    public void Closed_it_sends_nothing_more()
    {
        var outbox = Slow();
        Add(outbox, 0, 3);
        outbox.Close();
        _pages.Dequeue().SetResult();
        Add(outbox, 3, 1);
        Assert.Single(_sent);
    }

    [Fact]
    public async Task From_another_thread_every_number_arrives_once_and_in_order()
    {
        List<SpectrumBatch> sent = [];
        var sending = 0;
        var outbox = new SpectrumOutbox(1, async batch =>
        {
            Assert.Equal(1, Interlocked.Increment(ref sending)); // one at a time
            sent.Add(batch);
            await Task.Yield();
            Interlocked.Decrement(ref sending);
        });
        for (var i = 0; i < 5000; i++)
        {
            outbox.Add(i, [i], i);
            if (i % 40 == 0) await Task.Delay(1);
        }
        await Wait.Until(() => sent.Count > 0 && sent[^1].Hops == 5000);
        long next = 0;
        foreach (var batch in sent)
        {
            Assert.True(batch.First >= next);
            Assert.Equal(Enumerable.Range((int)batch.First, batch.Count).Select(i => (float)i), Values(batch));
            next = batch.First + batch.Count;
        }
    }
}
