using System.Text;
using System.Text.Json.Nodes;
using BrainHarness.App.Bridge;
using BrainHarness.App.Files;
using BrainHarness.App.Listening;
using BrainHarness.Audio;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.App.Tests;

public class AppBridgeTests
{
    private readonly FakePage _page = new();
    private readonly FakeDevice _device = new();
    private readonly StandInMicrophone _microphone = new();
    private readonly FakeSaver _saver = new();
    private readonly AppBridge _bridge;

    public AppBridgeTests() => _bridge = new(_page, _device, _microphone, _saver, Media.Settings, size => new ManagedAnalyzer(size));

    private sealed class FakePage : IPage
    {
        private readonly List<string> _texts = [];
        public Func<Task> Taking { get; set; } = () => Task.CompletedTask;
        public Action<JsonNode>? Answer { get; set; }

        public List<string> Texts
        {
            get
            {
                lock (_texts) return [.. _texts];
            }
        }

        public JsonNode[] Of(string t) => [.. Texts.Select(x => JsonNode.Parse(x)!).Where(m => (string?)m["t"] == t)];

        public Task SendAsync(string text)
        {
            lock (_texts) _texts.Add(text);
            Answer?.Invoke(JsonNode.Parse(text)!);
            return Taking();
        }
    }

    private sealed class FakeDevice : IDevice
    {
        public Exception? Broken { get; set; }
        public List<string> Calls { get; } = [];
        public PickedFile? Picked { get; set; }
        public bool AllowsFullScreen { get; set; } = true;
        public string Platform => "windows";
        public string Version => "1.2.3";

        private void Call(string what)
        {
            lock (Calls) Calls.Add(what);
            if (Broken is not null) throw Broken;
        }

        public Task CopyAsync(string text)
        {
            Call($"copy {text}");
            return Task.CompletedTask;
        }

        public Task<PickedFile?> PickAsync()
        {
            Call("pick");
            return Task.FromResult(Picked);
        }

        public Task<bool> SetFullScreenAsync(bool full)
        {
            Call($"full {full}");
            return Task.FromResult(full && AllowsFullScreen);
        }

        public Task KeepAwakeAsync(bool on)
        {
            Call($"awake {on}");
            return Task.CompletedTask;
        }
    }

    private sealed class FakeSaver : IFileSaver
    {
        public int Removed;
        public Exception? Broken { get; set; }

        public Task<IUnfinishedFile> CreateAsync(string name, string type, long size, CancellationToken cancel) =>
            Broken is null ? Task.FromResult<IUnfinishedFile>(new Unfinished(this)) : throw Broken;

        private sealed class Unfinished(FakeSaver saver) : IUnfinishedFile
        {
            private bool _finished;
            public Task WriteAsync(ReadOnlyMemory<byte> bytes) => Task.CompletedTask;

            public Task<string> FinishAsync()
            {
                _finished = true;
                return Task.FromResult("Pictures");
            }

            public ValueTask DisposeAsync()
            {
                if (!_finished) Interlocked.Increment(ref saver.Removed);
                return ValueTask.CompletedTask;
            }
        }
    }

    private void Say(string json) => _bridge.Receive(json);

    private async Task<string> DoneAsync(int id)
    {
        await Wait.Until(() => _page.Of("done").Any(m => (int)m["id"]! == id));
        return _page.Of("done").Single(m => (int)m["id"]! == id).ToJsonString();
    }

    [Fact]
    public void Ready_is_answered_with_hello()
    {
        Say("""{"t":"ready"}""");
        Assert.Equal(["""{"t":"hello","platform":"windows","version":"1.2.3"}"""], _page.Texts);
    }

    [Fact]
    public async Task A_new_page_ends_what_the_earlier_one_started()
    {
        Say("""{"t":"ready"}""");
        Say("""{"t":"mic.start","session":1}""");
        Say("""{"t":"file.start","id":1,"name":"a","type":"image/png","size":5}""");
        Say("""{"t":"screen","full":true}""");
        Say("""{"t":"awake","on":true}""");
        await Wait.Until(() => _microphone.IsOpen && _page.Of("file.next").Length == 1);
        Say("""{"t":"ready"}""");
        await Wait.Until(() => !_microphone.IsOpen && _saver.Removed == 1);
        Assert.Equal(["full True", "awake True", "awake False", "full False"], _device.Calls);
        Assert.Equal(2, _page.Of("hello").Length);
        Assert.Empty(_page.Of("done"));
    }

    [Fact]
    public async Task Listening_goes_through()
    {
        Say("""{"t":"mic.start","session":3}""");
        await Wait.Until(() => _page.Of("mic.state").Length == 1);
        _microphone.Listener.OnSamples(new float[256], 22050, 1000.5);
        Assert.Equal(1000.5, (double)_page.Of("mic.spectra").Single()["at"]!);
        Say("""{"t":"mic.pause","session":3}""");
        await Wait.Until(() => !_microphone.IsOpen);
        Say("""{"t":"mic.resume","session":3}""");
        await Wait.Until(() => _microphone.IsOpen);
        _bridge.SetVisible(false);
        await Wait.Until(() => !_microphone.IsOpen);
        _bridge.SetVisible(true);
        await Wait.Until(() => _microphone.IsOpen);
        Say("""{"t":"mic.stop","session":3}""");
        await Wait.Until(() => !_microphone.IsOpen);
    }

    [Fact]
    public async Task Files_copies_and_the_picker_are_answered()
    {
        Say("""{"t":"file.start","id":1,"name":"a","type":"image/png","size":5}""");
        Say("""{"t":"file.piece","id":1,"index":0,"data":"aGVsbG8="}""");
        Say("""{"t":"file.end","id":1}""");
        Assert.Equal("""{"t":"done","id":1,"ok":true,"where":"Pictures"}""", await DoneAsync(1));
        Say("""{"t":"copy","id":2,"text":"x y"}""");
        Assert.Equal("""{"t":"done","id":2,"ok":true}""", await DoneAsync(2));
        Assert.Equal(["copy x y"], _device.Calls);

        Say("""{"t":"pick","id":3}""");
        Assert.Contains("cancelled", await DoneAsync(3));
        _device.Picked = new("a.json", new MemoryStream([.. Encoding.UTF8.Preamble, .. "{}"u8]));
        Say("""{"t":"pick","id":4}""");
        Assert.Equal("""{"t":"done","id":4,"ok":true,"name":"a.json","text":"{}"}""", await DoneAsync(4));
        Assert.False(_device.Picked.Content.CanRead); // closed
    }

    [Theory]
    [InlineData(AppBridge.MaxPickedBytes, true)]
    [InlineData(AppBridge.MaxPickedBytes + 1, false)]
    public async Task A_picked_file_has_at_most_2_MB(int size, bool ok)
    {
        _device.Picked = new("a.json", new MemoryStream(Encoding.ASCII.GetBytes(new string('a', size))));
        Say("""{"t":"pick","id":1}""");
        var done = JsonNode.Parse(await DoneAsync(1))!;
        Assert.Equal(ok, (bool)done["ok"]!);
        Assert.Equal(ok ? null : "too-large", (string?)done["error"]);
    }

    [Fact]
    public void Full_screen_is_told_as_it_is()
    {
        Say("""{"t":"screen","full":true}""");
        _bridge.ScreenChanged(true); // known
        _bridge.ScreenChanged(false); // left with the system's own means
        _device.AllowsFullScreen = false;
        Say("""{"t":"screen","full":true}""");
        Assert.Equal([true, false, false], _page.Of("screen").Select(m => (bool)m["full"]!));
    }

    [Fact]
    public void The_screen_may_sleep_while_the_app_is_hidden()
    {
        Say("""{"t":"awake","on":true}""");
        Say("""{"t":"awake","on":true}""");
        _bridge.SetVisible(false);
        _bridge.SetVisible(true);
        Say("""{"t":"awake","on":false}""");
        _bridge.SetVisible(false);
        Assert.Equal(["awake True", "awake False", "awake True", "awake False"], _device.Calls);
    }

    [Fact]
    public async Task Back_asks_the_page()
    {
        Assert.False(await _bridge.BackAsync()); // no page yet
        Assert.Empty(_page.Texts);
        Say("""{"t":"ready"}""");
        foreach (var handled in new[] { true, false })
        {
            _page.Answer = m =>
            {
                if ((string?)m["t"] == "back") Say($$"""{"t":"back.done","id":{{m["id"]}},"handled":{{(handled ? "true" : "false")}}}""");
            };
            Assert.Equal(handled, await _bridge.BackAsync());
        }
    }

    [Fact]
    public async Task Back_waits_half_a_second_at_most()
    {
        Say("""{"t":"ready"}""");
        var clock = System.Diagnostics.Stopwatch.StartNew();
        Assert.False(await _bridge.BackAsync());
        Assert.InRange(clock.ElapsedMilliseconds, 450, 1500);
        Say("""{"t":"back.done","id":1,"handled":true}"""); // too late
        Say("""{"t":"back.done","id":99,"handled":true}""");
    }

    [Fact]
    public async Task Nothing_throws_when_everything_fails_and_every_request_is_answered()
    {
        _device.Broken = new InvalidOperationException("the device");
        _saver.Broken = new UnauthorizedAccessException();
        _microphone.Opening = _ => throw new InvalidOperationException("the driver");
        foreach (var example in JsonNode.Parse(File.ReadAllText(Repository.File("app/bridge-examples.json")))!["fromPage"]!.AsArray()) Say(example!.ToJsonString());
        foreach (var text in new[] { "", "{", "{}", """{"t":"new"}""" }) Say(text);
        _bridge.SetVisible(false);
        _bridge.SetVisible(true);
        Assert.Contains("denied", await DoneAsync(1));
        Assert.Contains("failed", await DoneAsync(2));
        Assert.Contains("failed", await DoneAsync(3));
        Assert.False((bool)_page.Of("screen").Single()["full"]!);
    }

    [Fact]
    public async Task A_page_that_is_gone_does_no_harm()
    {
        _page.Taking = () => throw new ObjectDisposedException("web view");
        Say("""{"t":"ready"}""");
        Say("""{"t":"mic.start","session":1}""");
        Say("""{"t":"copy","id":1,"text":"x"}""");
        await Wait.Until(() => _microphone.IsOpen);
        _microphone.Listener.OnSamples(new float[1024], 22050, 0);
        await _bridge.ResetAsync();
        Assert.False(_microphone.IsOpen);
    }
}
