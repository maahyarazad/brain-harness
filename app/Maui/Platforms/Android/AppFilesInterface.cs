using BrainHarness.App.Bridge;
using BrainHarness.App.Files;
using Space.Visualizationplayground.Studio; // made from AppFiles.java

using AWebView = Android.Webkit.WebView;

namespace BrainHarness.App;

/// <summary>Gives the page window.AppFiles (contracts/app-bridge.md § Files, 6).</summary>
internal sealed class AppFilesInterface : Java.Lang.Object, AppFiles.IReceiver
{
    private readonly AppBridge _bridge;
    private volatile bool _ownPage;

    private AppFilesInterface(AppBridge bridge) => _bridge = bridge;

    /// <summary>Before the page is loaded: afterwards it would be missing until the next page.</summary>
    public static AppFilesInterface AddTo(AWebView view, AppBridge bridge)
    {
        var receiver = new AppFilesInterface(bridge);
        view.AddJavascriptInterface(new AppFiles(receiver), "AppFiles");
        return receiver;
    }

    /// <summary>The web view begins a page. It never leaves the app's own ones; this is for the case that it did.</summary>
    public void PageStarted(string? address) =>
        _ownPage = Uri.TryCreate(address, UriKind.Absolute, out var uri) && PageAddresses.IsOwn(uri);

    /// <summary>Not on the UI thread. Nothing may throw: the page would see an error of Java.</summary>
    public string Piece(long id, int index, string? data)
    {
        if (!_ownPage || data is null) return FileProblem.Denied;
        try
        {
            return _bridge.PieceAsync(id, index, data).GetAwaiter().GetResult();
        }
        catch (Exception)
        {
            return FileProblem.WriteFailed;
        }
    }
}
