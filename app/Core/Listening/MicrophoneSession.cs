using BrainHarness.App.Bridge;
using BrainHarness.Audio;

namespace BrainHarness.App.Listening;

/// <summary>
/// The app's side of listening (contracts/app-bridge.md § Listening, data-model.md § 5): sound from the microphone →
/// the analysis rate → spectra → the page.
///
/// The calls only say what is wanted. One loop then opens and closes the microphone until it matches, so quick changes
/// in any order cannot open it twice or leave it open. It listens only when the page wants it and the app is visible.
/// </summary>
/// <param name="createAnalyzer">From a window size. When it throws, the page gets "unreachable".</param>
/// <param name="send">Must return at once; called while a lock is held, so that messages keep their order.</param>
public sealed class MicrophoneSession(IMicrophone microphone, MediaSettings settings, Func<int, ISpectrumAnalyzer> createAnalyzer, Func<AppMessage, Task> send)
{
    private readonly Lock _gate = new();

    // What is wanted
    private Session? _session;
    private bool _wanted;
    private bool _visible = true;

    // What there is
    private Period? _period;
    private Sound? _sound;
    private MicState? _told;
    private bool _working;
    private Task _loop = Task.CompletedTask;

    /// <summary>Listens for the page. An earlier session ends without an answer.</summary>
    public void Start(long session) => Change(() =>
    {
        _session = new Session(session);
        _wanted = true;
        _told = null;
    });

    public void Pause(long session) => Change(() =>
    {
        if (_session?.Number == session) _wanted = false;
    });

    public void Resume(long session) => Change(() =>
    {
        if (_session?.Number != session) return;
        _wanted = true;
        _told = null; // the page waits for "on", also when nothing had been closed yet
    });

    public void Stop(long session) => Change(() =>
    {
        if (_session?.Number == session) _session = null;
    });

    /// <summary>Ends whatever there is, without an answer.</summary>
    public void Stop() => Change(() => _session = null);

    public void SetVisible(bool visible) => Change(() => _visible = visible);

    /// <summary>Ends when the microphone is as it was last wanted.</summary>
    public Task SettledAsync()
    {
        lock (_gate) return _loop;
    }

    private bool Listens(Period? period) => _session is not null && _wanted && _visible && (period is null || period.Session == _session);

    private void Change(Action change)
    {
        Period? unwanted;
        lock (_gate)
        {
            change();
            unwanted = _period is not null && !Listens(_period) ? _period : null;
            if (!_working)
            {
                _working = true;
                _loop = Task.Run(LoopAsync);
            }
        }
        unwanted?.Cancel.Cancel(); // it may still be asking for permission
    }

    private async Task LoopAsync()
    {
        while (true)
        {
            Period? open = null;
            lock (_gate)
            {
                if (_period is not null)
                {
                    if (Listens(_period))
                    {
                        Settle();
                        return;
                    }
                    _period = null; // close it, below
                }
                else if (Listens(null))
                {
                    if (!PrepareSound()) continue;
                    open = _period = new Period(this, _session!);
                }
                else
                {
                    Settle();
                    return;
                }
            }
            if (open is null) await CloseAsync();
            else await OpenAsync(open);
        }
    }

    private void Settle()
    {
        if (_session is null) DropSound();
        Tell();
        _working = false;
    }

    private async Task CloseAsync()
    {
        try
        {
            await microphone.StopAsync();
        }
        catch
        {
            // It is gone either way
        }
    }

    private async Task OpenAsync(Period period)
    {
        string code;
        try
        {
            await microphone.StartAsync(period, period.Cancel.Token);
            lock (_gate) Opened(period);
            return;
        }
        catch (Exception e)
        {
            code = (e as MicrophoneException)?.Code ?? MicrophoneProblem.Lost;
        }
        lock (_gate)
        {
            _period = null;
            if (Listens(period)) Fail(code);
        }
    }

    private void Opened(Period period)
    {
        if (period != _period || period.IsOpen) return;
        period.IsOpen = true;
        Tell();
    }

    /// <summary>Tells the page how things are, unless it knows.</summary>
    private void Tell()
    {
        if (_session?.Number is not { } session) return;
        MicState state;
        if (!_wanted) state = new(session, "paused", Why: "asked");
        else if (!_visible) state = new(session, "paused", Why: "hidden");
        else if (_period is { IsOpen: true }) state = new(session, "on", new(settings.Input.SampleRate, settings.Fft.Size, settings.Fft.Hop, settings.Bins));
        else return;
        if (state == _told) return;
        _told = state;
        _ = send(state);
    }

    /// <summary>The session is over. The page starts a new one when the person presses "Try again".</summary>
    private void Fail(string code)
    {
        if (_session?.Number is not { } session) return;
        _session = null;
        _ = send(new MicState(session, "failed", Code: code));
    }

    private bool PrepareSound()
    {
        if (_sound?.Session != _session) DropSound();
        try
        {
            _sound ??= new Sound(_session!, settings, createAnalyzer(settings.Fft.Size), send);
            _sound.Restart();
            return true;
        }
        catch
        {
            Fail(MicrophoneProblem.Unreachable);
            return false;
        }
    }

    private void DropSound()
    {
        _sound?.Dispose();
        _sound = null;
    }

    private void OnSamples(Period period, ReadOnlySpan<float> mono, int sampleRate, double lastSampleAt)
    {
        lock (_gate)
        {
            if (period != _period || !Listens(period)) return; // a late block of a microphone that is being closed
            Opened(period);
            try
            {
                _sound!.Push(mono, sampleRate, lastSampleAt);
                return;
            }
            catch
            {
                Fail(MicrophoneProblem.Unreachable);
            }
        }
        Change(() => { }); // close the microphone
    }

    private void OnFailed(Period period, string code)
    {
        lock (_gate)
        {
            if (period != _period || !Listens(period)) return;
            Fail(code);
        }
        Change(() => { });
    }

    /// <summary>Compared as an object, not by its number: a page that was loaded again counts from 1 again.</summary>
    private sealed class Session(long number)
    {
        public long Number { get; } = number;
    }

    /// <summary>One time of listening, from opening the microphone to closing it.</summary>
    private sealed class Period(MicrophoneSession owner, Session session) : IMicrophoneListener
    {
        public Session Session { get; } = session;
        public CancellationTokenSource Cancel { get; } = new();
        public bool IsOpen { get; set; }

        public void OnSamples(ReadOnlySpan<float> mono, int sampleRate, double lastSampleAt) => owner.OnSamples(this, mono, sampleRate, lastSampleAt);
        public void OnFailed(string code) => owner.OnFailed(this, code);
    }

    /// <summary>Samples → spectra → messages, for one session. The numbers go on after a pause.</summary>
    private sealed class Sound(Session session, MediaSettings settings, ISpectrumAnalyzer analyzer, Func<AppMessage, Task> send) : IDisposable
    {
        private readonly SpectrumFramer _framer = new(analyzer, settings.Fft.Hop);
        private readonly SpectrumOutbox _outbox = new(settings.Bins, b => send(new MicSpectra(session.Number, b.First, b.Count, b.Hops, b.At, b.Data)));
        private readonly List<float> _converted = [];
        private StreamingResampler? _resampler;
        private int _fromRate;
        private int _pending; // samples that wait in the framer for the rest of their hop

        public Session Session { get; } = session;

        /// <summary>Before listening again: old samples must not run into new ones.</summary>
        public void Restart()
        {
            _framer.Restart();
            _resampler?.Reset();
            _pending = 0;
        }

        public void Push(ReadOnlySpan<float> mono, int sampleRate, double lastSampleAt)
        {
            if (_resampler is null || _fromRate != sampleRate)
            {
                _resampler = new StreamingResampler(sampleRate, settings.Input.SampleRate);
                _fromRate = sampleRate;
            }
            _converted.Clear();
            _resampler.Push(mono, _converted);
            var after = _pending + _converted.Count; // samples from here to the end of the block
            _framer.Push(System.Runtime.InteropServices.CollectionsMarshal.AsSpan(_converted), (index, magnitudes) =>
            {
                after -= settings.Fft.Hop;
                _outbox.Add(index, magnitudes, lastSampleAt - after * 1000.0 / settings.Input.SampleRate);
            });
            _pending = after;
        }

        public void Dispose()
        {
            _outbox.Close();
            _framer.Dispose();
        }
    }
}
