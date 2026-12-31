using System.Net.WebSockets;
using System.Text;
using BrainHarness.Server.Fft;
using Xunit;

namespace BrainHarness.Server.Tests;

public class SendQueueTests
{
    private static readonly float[] Spectrum = new float[257]; // 1,028 bytes

    private static async Task<List<string>> TakeAll(SendQueue queue)
    {
        List<string> all = [];
        while (true)
        {
            var next = await queue.NextAsync().WaitAsync(TimeSpan.FromSeconds(5));
            queue.Sent(next);
            if (next.IsClose)
            {
                all.Add($"close {(int)next.Code} {next.Reason}");
                return all;
            }
            all.Add(next.Type == WebSocketMessageType.Text ? Encoding.UTF8.GetString(next.Bytes) : $"spectrum {next.Bytes.Length}");
        }
    }

    [Fact]
    public async Task Spectra_above_the_limit_are_skipped_and_reported_just_before_the_next_one()
    {
        var queue = new SendQueue(2000);
        for (var i = 0; i < 7; i++) queue.Spectrum(Spectrum); // two fit: 1,028 waiting is not above 2,000, but 2,056 is
        queue.Sent(await queue.NextAsync());
        queue.Spectrum(Spectrum);
        queue.Close(WebSocketCloseStatus.NormalClosure, "idle");
        Assert.Equal(["spectrum 1028", """{"type":"drop","where":"output","frames":5}""", "spectrum 1028", "close 1000 idle"], await TakeAll(queue));
    }

    [Fact]
    public async Task A_message_being_sent_still_waits()
    {
        var queue = new SendQueue(1000);
        queue.Spectrum(Spectrum);
        await queue.NextAsync(); // taken, but the client has not got it yet
        queue.Spectrum(Spectrum);
        queue.Close(WebSocketCloseStatus.NormalClosure, "");
        Assert.Equal(["close 1000 "], await TakeAll(queue));
    }

    [Fact]
    public async Task Only_the_first_close_counts_and_nothing_follows_it()
    {
        var queue = new SendQueue(1000);
        queue.Text("a"u8.ToArray());
        Assert.True(queue.Close((WebSocketCloseStatus)1013, "first"));
        Assert.False(queue.Close(WebSocketCloseStatus.NormalClosure, "second"));
        Assert.False(queue.IsOpen);
        queue.Text("b"u8.ToArray());
        queue.Spectrum(Spectrum);
        Assert.Equal(["a", "close 1013 first"], await TakeAll(queue));
    }

    [Fact]
    public async Task Discarding_leaves_only_the_close()
    {
        var queue = new SendQueue(100000);
        for (var i = 0; i < 5; i++) queue.Spectrum(Spectrum);
        queue.Close(WebSocketCloseStatus.NormalClosure, "", discard: true);
        Assert.Equal(["close 1000 "], await TakeAll(queue));
    }

    [Fact]
    public async Task Spectra_are_little_endian_floats()
    {
        var queue = new SendQueue(1000);
        queue.Spectrum([1f, -2.5f]);
        Assert.Equal([0, 0, 0x80, 0x3f, 0, 0, 0x20, 0xc0], (await queue.NextAsync()).Bytes);
    }
}
