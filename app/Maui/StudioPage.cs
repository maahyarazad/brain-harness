using BrainHarness.App.Bridge;
using BrainHarness.App.Files;
using BrainHarness.App.Listening;
using BrainHarness.Audio;

namespace BrainHarness.App;

/// <summary>
/// The only page: the studio in a web view, and the bridge to it (contracts/app-bridge.md). What differs between Windows
/// and Android is in the other part of this class, in Platforms/.
/// </summary>
public sealed partial class StudioPage : ContentPage, IPage
{
    private readonly AppBridge _bridge;
    private HybridWebView _web;
    private bool _closed;

    public StudioPage(MediaSettings settings)
    {
        // The studio's own background, so nothing flashes before it is there
        this.SetAppThemeColor(BackgroundColorProperty, Color.FromArgb("#f4f2ef"), Color.FromArgb("#121016"));
        var microphone = CreateMicrophone(settings);
        var saver = CreateSaver();
        IDevice device = new MauiDevice(this);
#if CHECKS
        CheckMode.Replace(ref microphone, ref saver, ref device);
#endif
        _bridge = new AppBridge(this, device, microphone, saver, settings);
        Content = _web = CreateWebView();
    }

    /// <summary>What is missing for the studio, and where to get it. Null when it can run.</summary>
    public static partial (string Text, Uri Address)? Problem();

    private static partial IMicrophone CreateMicrophone(MediaSettings settings);
    private static partial IFileSaver CreateSaver();

    /// <summary>Sets up what only this system's web view has.</summary>
    partial void Prepare(HybridWebView web);

    /// <summary>Ends what the system still keeps of a web view that was removed.</summary>
    static partial void End(object? view);

    /// <summary>Connects what tells whether the app can be seen.</summary>
    partial void Watch(Window window);

    public Task SendAsync(string text) => Dispatcher.DispatchAsync(() =>
    {
        if (!_closed) _web.SendRawMessage(text);
    });

    /// <summary>For the window that shows this page. The system's own window exists only when its handler is there.</summary>
    public void Follow(Window window)
    {
        window.HandlerChanged += (_, _) =>
        {
            if (window.Handler is not null) Watch(window);
        };
        window.Destroying += (_, _) => Close();
    }

    private HybridWebView CreateWebView()
    {
        var web = new HybridWebView { HybridRoot = "wwwroot", DefaultFile = "index.html" };
        web.RawMessageReceived += (_, e) =>
        {
            if (e.Message is { } text) _bridge.Receive(text);
        };
        web.WebResourceRequested += (_, e) => PageRequests.Answer(e);
        Prepare(web);
        return web;
    }

    /// <summary>A new web view, when the system ended the program behind the old one.</summary>
    private void Restart()
    {
        if (_closed) return;
        _ = _bridge.ResetAsync();
        var old = _web;
        Content = _web = CreateWebView();
        Remove(old);
    }

    private static void Remove(HybridWebView web)
    {
        try
        {
            var view = web.Handler?.PlatformView;
            web.Handler?.DisconnectHandler();
            End(view);
        }
        catch
        {
            // There may be nothing left to close
        }
    }

    private void Close()
    {
        _closed = true;
        _ = _bridge.ResetAsync();
        Remove(_web); // Android may open a new window in the same program, and this page would go on unseen
    }
}
