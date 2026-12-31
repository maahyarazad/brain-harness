using System.Buffers.Text;
using System.Runtime.InteropServices;
using BrainHarness.App.Bridge;
using BrainHarness.App.Listening;
using BrainHarness.Audio;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.App.Tests;

/// <summary>Every row of specs/008-csharp-maui/data-model.md § 5, and what can go wrong between them.</summary>
public class MicrophoneSessionTests
{
    private const double HopMs = 256 * 1000.0 / 22050;

    private readonly StandInMicrophone _microphone = new();
    private readonly Inbox _inbox = new();
    private readonly MicrophoneSession _session;

    public MicrophoneSessionTests() => _session = Create(_microphone);

    private MicrophoneSession Create(IMicrophone microphone, Func<int, ISpectrumAnalyzer>? analyzer = null) =>
        new(microphone, Media.Settings, analyzer ?? (size => new ManagedAnalyzer(size)), message =>
        {
            _inbox.Add(message);
            return Task.CompletedTask;
        });

    /// <summary>Sound at the analysis rate, so the numbers are easy to follow.</summary>
    private void Hear(int samples, double at = 0, int rate = 22050) => _microphone.Listener.OnSamples(new float[samples], rate, at);

    private async Task StartedAsync(long session = 1)
    {
        _session.Start(session);
        await _session.SettledAsync();
    }

    [Fact]
    public async Task Listening_tells_the_settings_and_then_sends_spectra()
    {
        await StartedAsync();
        Assert.Equal(new MicState(1, "on", new(22050, 512, 256, 257)), Assert.Single(_inbox.All));
        Hear(600, at: 5000); // two hops and 88 samples
        Hear(168, at: 5000 + 168 * 1000 / 22050.0); // the rest of the third
        var spectra = _inbox.Of<MicSpectra>();
        Assert.Equal([0L, 1L, 2L], spectra.Select(s => s.First));
        Assert.Equal([1L, 2L, 3L], spectra.Select(s => s.Hops));
        Assert.Equal(5000 - 88 * 1000 / 22050.0, spectra[1].At, 6);
        Assert.Equal(HopMs, spectra[1].At - spectra[0].At, 6);
        Assert.Equal(HopMs, spectra[2].At - spectra[1].At, 6);
    }

    [Fact]
    public async Task Sound_before_the_microphone_has_answered_is_not_lost()
    {
        var answer = new TaskCompletionSource();
        var early = new EarlyMicrophone(answer.Task);
        var session = Create(early);
        session.Start(1);
        await Wait.Until(() => _inbox.Of<MicSpectra>().Count == 1);
        answer.SetResult();
        await session.SettledAsync();
        Assert.IsType<MicState>(_inbox.All[0]); // "on" comes first
        Assert.Equal(["on"], _inbox.States);
    }

    private sealed class EarlyMicrophone(Task answer) : IMicrophone
    {
        public Task StartAsync(IMicrophoneListener listener, CancellationToken cancel)
        {
            listener.OnSamples(new float[256], 22050, 0);
            return answer;
        }

        public Task StopAsync() => Task.CompletedTask;
    }

    [Fact]
    public async Task Pause_closes_the_microphone_and_the_numbers_go_on()
    {
        await StartedAsync();
        Hear(256 + 100);
        _session.Pause(1);
        await _session.SettledAsync();
        Assert.False(_microphone.IsOpen);
        _session.Resume(1);
        await _session.SettledAsync();
        Assert.True(_microphone.IsOpen);
        Hear(255);
        Assert.Single(_inbox.Of<MicSpectra>()); // the 100 samples from before the pause do not count
        Hear(1);
        Assert.Equal([0L, 1L], _inbox.Of<MicSpectra>().Select(s => s.First));
        Assert.Equal(["on", "paused asked", "on"], _inbox.States);
    }

    [Fact]
    public async Task Old_sound_does_not_run_into_new_sound()
    {
        await StartedAsync();
        _microphone.Listener.OnSamples(Tone.Sine(1000, 1, 48000), 48000, 0);
        _session.Pause(1);
        _session.Resume(1);
        _session.Pause(1);
        await _session.SettledAsync();
        _session.Resume(1);
        await _session.SettledAsync();
        var before = _inbox.Of<MicSpectra>().Count;
        Hear(4800, rate: 48000);
        var first = _inbox.Of<MicSpectra>()[before];
        Assert.All(MemoryMarshal.Cast<byte, float>(Base64Url.DecodeFromChars(first.Data)).ToArray(), v => Assert.Equal(0, v));
    }

    [Fact]
    public async Task It_listens_only_while_the_app_is_visible()
    {
        await StartedAsync();
        _session.SetVisible(false);
        await _session.SettledAsync();
        Assert.False(_microphone.IsOpen);
        _session.SetVisible(true); // by itself again
        await _session.SettledAsync();
        Assert.True(_microphone.IsOpen);
        Assert.Equal(["on", "paused hidden", "on"], _inbox.States);
    }

    [Fact]
    public async Task Paused_by_the_person_it_stays_off_when_the_app_comes_back()
    {
        await StartedAsync();
        _session.Pause(1);
        _session.SetVisible(false);
        await _session.SettledAsync();
        _session.SetVisible(true);
        await _session.SettledAsync();
        Assert.False(_microphone.IsOpen);
        Assert.Equal(["on", "paused asked"], _inbox.States);
    }

    [Fact]
    public async Task Started_while_hidden_it_waits()
    {
        _session.SetVisible(false);
        await StartedAsync();
        Assert.Equal(0, _microphone.Opened);
        _session.SetVisible(true);
        await _session.SettledAsync();
        Assert.Equal(["paused hidden", "on"], _inbox.States);
    }

    [Fact]
    public async Task Stop_closes_it_without_an_answer_and_late_sound_is_ignored()
    {
        await StartedAsync();
        _session.Stop(1);
        Hear(1024);
        await _session.SettledAsync();
        Hear(1024);
        _microphone.Listener.OnFailed(MicrophoneProblem.Lost);
        await _session.SettledAsync();
        Assert.False(_microphone.IsOpen);
        Assert.Equal(["on"], _inbox.States);
        Assert.Empty(_inbox.Of<MicSpectra>());
    }

    [Theory]
    [InlineData(MicrophoneProblem.Denied)]
    [InlineData(MicrophoneProblem.Missing)]
    [InlineData(MicrophoneProblem.Busy)]
    public async Task A_microphone_that_does_not_open_gives_its_code_and_can_be_tried_again(string code)
    {
        _microphone.Opening = _ => throw new MicrophoneException(code);
        await StartedAsync();
        _session.SetVisible(false);
        _session.SetVisible(true); // a failed session does not try again by itself
        await _session.SettledAsync();
        Assert.Equal([$"failed {code}"], _inbox.States);
        _microphone.Opening = _ => Task.CompletedTask;
        await StartedAsync(2);
        Assert.Equal([$"failed {code}", "on"], _inbox.States);
        Assert.False(_microphone.Misused);
    }

    [Fact]
    public async Task Any_other_failure_reads_as_lost()
    {
        _microphone.Opening = _ => throw new InvalidOperationException("a driver's mistake");
        await StartedAsync();
        Assert.Equal(["failed lost"], _inbox.States);
    }

    [Fact]
    public async Task A_microphone_that_stops_working_is_closed()
    {
        await StartedAsync();
        _microphone.Closing = () => throw new InvalidOperationException("already gone");
        _microphone.Listener.OnFailed(MicrophoneProblem.Lost);
        await Wait.Until(() => !_microphone.IsOpen);
        await _session.SettledAsync();
        Assert.Equal(["on", "failed lost"], _inbox.States);
    }

    [Fact]
    public async Task Without_FFTW_it_is_unreachable_and_the_microphone_stays_closed()
    {
        var session = Create(_microphone, _ => throw new DllNotFoundException("fftw3f"));
        session.Start(1);
        await session.SettledAsync();
        Assert.Equal(["failed unreachable"], _inbox.States);
        Assert.Equal(0, _microphone.Opened);
    }

    [Fact]
    public async Task An_analysis_that_breaks_is_unreachable_too()
    {
        var session = Create(_microphone, size => new Broken(size));
        session.Start(1);
        await session.SettledAsync();
        Hear(256);
        await Wait.Until(() => !_microphone.IsOpen);
        Assert.Equal(["on", "failed unreachable"], _inbox.States);
    }

    private sealed class Broken(int size) : ISpectrumAnalyzer
    {
        public int Size => size;
        public int Bins => size / 2 + 1;
        public void Analyze(ReadOnlySpan<float> frame, Span<float> magnitudes) => throw new InvalidOperationException();
        public void Dispose() { }
    }

    [Fact]
    public async Task Stopped_while_the_person_is_asked_it_never_opens()
    {
        _microphone.Opening = cancel => Task.Delay(Timeout.Infinite, cancel);
        _session.Start(1);
        await Task.Delay(20);
        _session.Stop(1);
        await _session.SettledAsync();
        Assert.Equal(0, _microphone.Opened);
        Assert.Empty(_inbox.All);
    }

    [Fact]
    public async Task A_permission_that_comes_too_late_closes_it_again()
    {
        var permission = new TaskCompletionSource();
        _microphone.Opening = _ => permission.Task; // does not look at the cancellation
        _session.Start(1);
        await Task.Delay(20);
        _session.Pause(1);
        permission.SetResult();
        await _session.SettledAsync();
        Assert.Equal((1, 1), (_microphone.Opened, _microphone.Closed));
        Assert.Equal(["paused asked"], _inbox.States);
    }

    [Fact]
    public async Task A_new_session_ends_the_old_one_and_counts_from_0()
    {
        await StartedAsync();
        Hear(512);
        var old = _microphone.Listener;
        await StartedAsync(2);
        old.OnSamples(new float[512], 22050, 0);
        Hear(256);
        Assert.Equal([(1L, 0L), (1L, 1L), (2L, 0L)], _inbox.Of<MicSpectra>().Select(s => (s.Session, s.First)));
        Assert.Equal((2, 1), (_microphone.Opened, _microphone.Closed));
    }

    [Fact]
    public async Task A_page_loaded_again_uses_the_same_number_for_another_session()
    {
        await StartedAsync();
        Hear(512);
        _session.Stop();
        await StartedAsync(); // at once, before the first was closed
        Hear(256);
        Assert.Equal([0L, 1L, 0L], _inbox.Of<MicSpectra>().Select(s => s.First));
        Assert.Equal(["on", "on"], _inbox.States);
    }

    [Fact]
    public async Task Messages_for_another_session_change_nothing()
    {
        await StartedAsync(5);
        _session.Pause(4);
        _session.Stop(4);
        _session.Resume(4);
        await _session.SettledAsync();
        Assert.Equal((1, 0), (_microphone.Opened, _microphone.Closed));
    }

    [Fact]
    public async Task Resume_is_always_answered()
    {
        await StartedAsync();
        _session.Pause(1);
        _session.Resume(1); // perhaps before anything was closed
        await _session.SettledAsync();
        Assert.True(_microphone.IsOpen);
        Assert.Equal("on", _inbox.States[^1]);
        Assert.True(_inbox.States.Count >= 2);
    }

    [Fact]
    public async Task Quick_changes_in_any_order_end_as_the_last_one_says()
    {
        var random = new Random(8);
        _microphone.Opening = _ => Task.Delay(random.Next(3));
        _microphone.Closing = () => Task.Delay(1);
        for (var round = 0; round < 40; round++)
        {
            long session = 0;
            var (wanted, visible) = (false, true);
            for (var i = 0; i < 25; i++)
            {
                switch (random.Next(6))
                {
                    case 0: _session.Start(++session); wanted = true; break;
                    case 1: _session.Pause(session); wanted = false; break;
                    case 2: _session.Resume(session); wanted = session > 0; break;
                    case 3: _session.Stop(session); session = 0; wanted = false; break;
                    case 4: _session.SetVisible(visible = !visible); break;
                    default: await Task.Delay(random.Next(3)); break;
                }
            }
            await _session.SettledAsync();
            Assert.Equal(wanted && visible, _microphone.IsOpen);
            if (session > 0) Assert.Equal(!wanted ? "paused asked" : visible ? "on" : "paused hidden", _inbox.States[^1]);
            _session.Stop();
            _session.SetVisible(true);
            await _session.SettledAsync();
            Assert.False(_microphone.IsOpen);
        }
        Assert.False(_microphone.Misused);
    }

    [Fact]
    public async Task A_tone_comes_out_at_its_place_86_times_a_second_with_the_real_FFT()
    {
        Native.NeedsFftw();
        var session = Create(new ToneMicrophone(48000, 1000), Analyzers.Create);
        session.Start(1);
        await Task.Delay(1500);
        session.Stop(1);
        await session.SettledAsync();
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var spectra = _inbox.Of<MicSpectra>();
        Assert.InRange(spectra[^1].Hops, 86, 135);
        Assert.InRange(now - spectra[^1].At, 0, 500);
        var elapsed = spectra[^1].At - spectra[0].At;
        Assert.Equal(spectra[^1].Hops - spectra[0].Hops, elapsed / HopMs, 1); // the times follow the samples
        var last = MemoryMarshal.Cast<byte, float>(Base64Url.DecodeFromChars(spectra[^1].Data));
        Assert.InRange(Tone.Peak(last[..257]) * 22050.0 / 512, 960, 1040);
    }

    [Fact]
    public async Task Given_samples_are_played_once_from_the_start()
    {
        var heard = new List<float>();
        var microphone = new ToneMicrophone(8000, [1, 2, 3]);
        var listener = new Collecting(heard);
        await microphone.StartAsync(listener, default);
        await Wait.Until(() => heard.Count >= 160);
        await microphone.StopAsync();
        var count = heard.Count;
        await Task.Delay(30);
        Assert.Equal(count, heard.Count);
        Assert.Equal([1, 2, 3, 0], heard[..4]);
        Assert.All(heard[3..], v => Assert.Equal(0, v));
    }

    private sealed class Collecting(List<float> heard) : IMicrophoneListener
    {
        public void OnSamples(ReadOnlySpan<float> mono, int sampleRate, double lastSampleAt) => heard.AddRange(mono);
        public void OnFailed(string code) => Assert.Fail(code);
    }
}
