using System.Diagnostics;
using BrainHarness.App.Bridge;
using BrainHarness.App.Listening;
using BrainHarness.Audio;
using BrainHarness.Tests;

namespace BrainHarness.App.Tests;

/// <summary>Collects what is sent to the page.</summary>
internal sealed class Inbox
{
    private readonly List<AppMessage> _messages = [];

    public void Add(AppMessage message)
    {
        lock (_messages) _messages.Add(message);
    }

    public List<AppMessage> All
    {
        get
        {
            lock (_messages) return [.. _messages];
        }
    }

    public List<T> Of<T>() => [.. All.OfType<T>()];

    /// <summary>For example "on", "paused asked", "failed busy".</summary>
    public List<string> States => [.. Of<MicState>().Select(s => string.Join(' ', new[] { s.State, s.Why, s.Code }.Where(x => x is not null)))];
}

internal static class Wait
{
    public static async Task Until(Func<bool> check, int milliseconds = 5000)
    {
        var clock = Stopwatch.StartNew();
        while (!check())
        {
            if (clock.ElapsedMilliseconds > milliseconds) throw new TimeoutException("It did not happen in time.");
            await Task.Delay(2);
        }
    }
}

/// <summary>A microphone that the test plays by hand. It notices when its calls overlap or do not match.</summary>
internal sealed class StandInMicrophone : IMicrophone
{
    private int _calls;
    private volatile IMicrophoneListener? _listener;

    /// <summary>What opening waits for, for example the person's permission.</summary>
    public Func<CancellationToken, Task> Opening { get; set; } = _ => Task.CompletedTask;
    public Func<Task> Closing { get; set; } = () => Task.CompletedTask;
    public int Opened { get; private set; }
    public int Closed { get; private set; }
    public bool IsOpen => Opened > Closed;
    public bool Misused { get; private set; }

    /// <summary>The listener of the last start, also after the stop.</summary>
    public IMicrophoneListener Listener => _listener ?? throw new InvalidOperationException("It was never started.");

    public async Task StartAsync(IMicrophoneListener listener, CancellationToken cancel)
    {
        Enter(mustBeOpen: false);
        try
        {
            await Opening(cancel);
            _listener = listener;
            Opened++;
        }
        finally
        {
            Interlocked.Decrement(ref _calls);
        }
    }

    public async Task StopAsync()
    {
        Enter(mustBeOpen: true);
        try
        {
            Closed++;
            await Closing();
        }
        finally
        {
            Interlocked.Decrement(ref _calls);
        }
    }

    private void Enter(bool mustBeOpen)
    {
        if (Interlocked.Increment(ref _calls) != 1 || IsOpen != mustBeOpen) Misused = true;
    }
}

internal static class Media
{
    public static MediaSettings Settings { get; } = MediaSettings.Load(Repository.File($"server/{MediaSettings.FileName}"));
}
