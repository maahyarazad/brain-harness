using System.Text;
using BrainHarness.App.Files;
using BrainHarness.App.Listening;
using BrainHarness.Audio;

namespace BrainHarness.App.Bridge;

/// <summary>
/// The app's side of contracts/app-bridge.md. Nothing throws out of it: on Android that would end the web view.
/// </summary>
/// <param name="createAnalyzer">For tests. Otherwise the FFT of this build.</param>
public sealed class AppBridge(
    IPage page, IDevice device, IMicrophone microphone, IFileSaver saver, MediaSettings settings, Func<int, ISpectrumAnalyzer>? createAnalyzer = null)
{
    public const int MaxPickedBytes = 2 * 1024 * 1024;
    public static readonly TimeSpan BackAnswerWithin = TimeSpan.FromMilliseconds(500);
    private const string Failed = "failed";

    private readonly Lock _gate = new();
    private readonly MicrophoneSession _microphone = new(microphone, settings, createAnalyzer ?? Analyzers.Create, message => SendAsync(page, message));
    private readonly FileReceiver _files = new(saver, message => _ = SendAsync(page, message));
    private readonly Dictionary<long, TaskCompletionSource<bool>> _backs = [];
    private long _lastBack;
    private bool _ready;
    private bool _visible = true;
    private bool _awakeWanted;
    private bool _awake;
    private bool _full;

    /// <summary>Takes a message of the page.</summary>
    public async void Receive(string text)
    {
        try
        {
            await HandleAsync(BridgeJson.Read(text));
        }
        catch
        {
            // See above. Requests are answered where they are handled
        }
    }

    /// <summary>A piece of a large file that did not come as a message (contracts/app-bridge.md § Files, 6).</summary>
    /// <returns>Empty, or the error.</returns>
    public Task<string> PieceAsync(long id, int index, string data) => _files.PieceAsync(new FilePiece(id, index, data));

    /// <summary>The app came to the front, or left the screen: then the microphone is closed and the screen may sleep.</summary>
    public void SetVisible(bool visible)
    {
        lock (_gate) _visible = visible;
        _microphone.SetVisible(visible);
        _ = ApplyAwakeAsync();
    }

    /// <summary>Full screen changed by the system's own means.</summary>
    public void ScreenChanged(bool full)
    {
        lock (_gate)
        {
            if (_full == full) return;
            _full = full;
        }
        Send(new ScreenIs(full));
    }

    /// <summary>Android's Back. False: nothing was open on the page, or it did not answer in time.</summary>
    public async Task<bool> BackAsync()
    {
        long id;
        var answer = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            if (!_ready) return false;
            id = ++_lastBack;
            _backs[id] = answer;
        }
        Send(new Back(id));
        try
        {
            return await answer.Task.WaitAsync(BackAnswerWithin);
        }
        catch (TimeoutException)
        {
            return false;
        }
        finally
        {
            lock (_gate) _backs.Remove(id);
        }
    }

    /// <summary>Closes the microphone and removes unfinished files: for a new page, and when the app closes.</summary>
    public async Task ResetAsync()
    {
        _microphone.Stop();
        await Task.WhenAll(_microphone.SettledAsync(), _files.ResetAsync());
    }

    private async Task HandleAsync(PageMessage? message)
    {
        switch (message)
        {
            case Ready: await StartPageAsync(); break;
            case MicStart m: _microphone.Start(m.Session); break;
            case MicPause m: _microphone.Pause(m.Session); break;
            case MicResume m: _microphone.Resume(m.Session); break;
            case MicStop m: _microphone.Stop(m.Session); break;
            case FileStart m: _files.Start(m); break;
            case FilePiece m: _files.Piece(m); break;
            case FileEnd m: _files.End(m); break;
            case FileCancel m: _files.Cancel(m); break;
            case Copy m: await AnswerAsync(m.Id, () => CopyAsync(m)); break;
            case Pick m: await AnswerAsync(m.Id, () => PickAsync(m)); break;
            case SetScreen m: await SetScreenAsync(m.Full); break;
            case Awake m:
                lock (_gate) _awakeWanted = m.On;
                await ApplyAwakeAsync();
                break;
            case BackDone m:
                lock (_gate)
                {
                    if (_backs.TryGetValue(m.Id, out var back)) back.TrySetResult(m.Handled);
                }
                break;
        }
    }

    /// <summary>A page begins to listen. Whatever an earlier one had started ends first.</summary>
    private async Task StartPageAsync()
    {
        bool leave;
        lock (_gate)
        {
            _ready = true;
            _awakeWanted = false;
            leave = _full;
            _full = false;
        }
        // "hello" at once: the page waits for it, and has asked for nothing yet. What ends here answers no more
        var ending = ResetAsync();
        Send(new Hello(device.Platform, device.Version));
        await ApplyAwakeAsync();
        if (leave)
        {
            try
            {
                await device.SetFullScreenAsync(false);
            }
            catch
            {
                // It stays as it is
            }
        }
        await ending;
    }

    /// <summary>One "done" for each request, whatever happens.</summary>
    private async Task AnswerAsync(long id, Func<Task<Done>> work)
    {
        Done done;
        try
        {
            done = await work();
        }
        catch
        {
            done = Done.Failed(id, Failed);
        }
        Send(done);
    }

    private async Task<Done> CopyAsync(Copy message)
    {
        await device.CopyAsync(message.Text);
        return new Done(message.Id, true);
    }

    private async Task<Done> PickAsync(Pick message)
    {
        if (await device.PickAsync() is not { } file) return Done.Failed(message.Id, FileProblem.Cancelled);
        await using var content = file.Content;
        var bytes = new byte[MaxPickedBytes + 1]; // the length is not always known before reading
        var length = await content.ReadAtLeastAsync(bytes, bytes.Length, throwOnEndOfStream: false);
        if (length > MaxPickedBytes) return Done.Failed(message.Id, "too-large");
        using var reader = new StreamReader(new MemoryStream(bytes, 0, length), Encoding.UTF8);
        return new Done(message.Id, true, Name: file.Name, Text: await reader.ReadToEndAsync());
    }

    private async Task SetScreenAsync(bool full)
    {
        bool now;
        try
        {
            now = await device.SetFullScreenAsync(full);
        }
        catch
        {
            lock (_gate) now = _full;
        }
        lock (_gate) _full = now;
        Send(new ScreenIs(now));
    }

    private async Task ApplyAwakeAsync()
    {
        bool on;
        lock (_gate)
        {
            on = _awakeWanted && _visible;
            if (on == _awake) return;
            _awake = on;
        }
        try
        {
            await device.KeepAwakeAsync(on);
        }
        catch
        {
            // The screen may sleep. Everything else works
        }
    }

    private void Send(AppMessage message) => _ = SendAsync(page, message);

    private static async Task SendAsync(IPage page, AppMessage message)
    {
        try
        {
            await page.SendAsync(BridgeJson.Write(message));
        }
        catch
        {
            // The page is gone
        }
    }
}
