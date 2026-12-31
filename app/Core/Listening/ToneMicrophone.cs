using System.Diagnostics;

namespace BrainHarness.App.Listening;

/// <summary>In place of a microphone, for checks: a tone, or given samples once and then silence, at real speed.</summary>
public sealed class ToneMicrophone : IMicrophone
{
    private const int BlocksPerSecond = 100;

    private readonly int _sampleRate;
    private readonly Func<long, float> _sample;
    private CancellationTokenSource? _stop;
    private Task _playing = Task.CompletedTask;

    public ToneMicrophone(int sampleRate, double frequency, double amplitude = 0.5)
    {
        _sampleRate = sampleRate;
        _sample = i => (float)(amplitude * Math.Sin(2 * Math.PI * frequency * i / sampleRate));
    }

    /// <summary>Every start plays them from the beginning.</summary>
    public ToneMicrophone(int sampleRate, float[] samples)
    {
        _sampleRate = sampleRate;
        _sample = i => i < samples.Length ? samples[i] : 0;
    }

    public Task StartAsync(IMicrophoneListener listener, CancellationToken cancel)
    {
        cancel.ThrowIfCancellationRequested();
        _stop = new CancellationTokenSource();
        var stop = _stop.Token;
        _playing = Task.Run(() => PlayAsync(listener, stop), CancellationToken.None);
        return Task.CompletedTask;
    }

    public async Task StopAsync()
    {
        _stop?.Cancel();
        await _playing;
    }

    private async Task PlayAsync(IMicrophoneListener listener, CancellationToken stop)
    {
        var block = new float[_sampleRate / BlocksPerSecond];
        var began = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var clock = Stopwatch.StartNew();
        for (long given = 0; !stop.IsCancellationRequested;)
        {
            // A block is ready when its last sample has "sounded"
            var due = (given + block.Length) * 1000.0 / _sampleRate;
            var wait = due - clock.Elapsed.TotalMilliseconds;
            if (wait > 0)
            {
                try
                {
                    await Task.Delay(TimeSpan.FromMilliseconds(Math.Ceiling(wait)), stop);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }
            for (var i = 0; i < block.Length; i++) block[i] = _sample(given + i);
            given += block.Length;
            listener.OnSamples(block, _sampleRate, began + due);
        }
    }
}
