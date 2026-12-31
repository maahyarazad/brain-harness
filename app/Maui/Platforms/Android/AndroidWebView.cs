using System.Text.RegularExpressions;
using Android.App;
using Android.Webkit;
using BrainHarness.App.Bridge;
using BrainHarness.App.Files;
using BrainHarness.App.Listening;
using BrainHarness.Audio;
using Microsoft.Maui.Handlers;
using Microsoft.Maui.Platform;
using AWebView = Android.Webkit.WebView;

namespace BrainHarness.App;

/// <summary>The studio's page on Android: the system's web view, and nothing from outside.</summary>
public sealed partial class StudioPage
{
    /// <summary>The browser version that Vite builds the studio for.</summary>
    private const int OldestWebView = 111;

    public static partial (string Text, Uri Address)? Problem()
    {
        try
        {
            // The same on every Android version, and it throws when there is no web view
            var name = WebSettings.GetDefaultUserAgent(Android.App.Application.Context) ?? "";
            if (ChromeVersion().Match(name) is { Success: true } found && int.Parse(found.Groups[1].Value) >= OldestWebView) return null;
        }
        catch (Exception)
        {
            // The same advice helps
        }
        return ($"This app needs Android System WebView, version {OldestWebView} or later. Install or update it, then start the app again.",
            new Uri("https://play.google.com/store/apps/details?id=com.google.android.webview"));
    }

    [GeneratedRegex(@"Chrome/(\d{1,5})\.")]
    private static partial Regex ChromeVersion();

    private static partial IMicrophone CreateMicrophone(MediaSettings settings) => new AudioRecordMicrophone(settings.App.AndroidMicrophoneRate);

    private static partial IFileSaver CreateSaver() =>
        OperatingSystem.IsAndroidVersionAtLeast(29) ? new MediaStoreFileSaver() : new PublicFolderSaver();

    partial void Prepare(HybridWebView web)
    {
        SafeAreaEdges = AndroidScreen.EdgesFor(full: false);
        AppFilesInterface? files = null;
        web.WebViewInitialized += (_, e) =>
        {
            files = AppFilesInterface.AddTo(e.PlatformArgs!.Sender, _bridge);
            var settings = e.PlatformArgs.Settings;
            settings.AllowFileAccess = false;
            settings.AllowContentAccess = false;
            settings.SetGeolocationEnabled(false);
        };
        web.HandlerChanged += (_, _) =>
        {
            if (web.Handler is HybridWebViewHandler { PlatformView: { } view } handler) view.SetWebViewClient(new Client(this, handler, files));
        };
    }

    static partial void End(object? view) => (view as AWebView)?.Destroy();

    partial void Watch(Window window)
    {
        window.Stopped += (_, _) => _bridge.SetVisible(false);
        window.Resumed += (_, _) => _bridge.SetVisible(true);
        if ((window.Handler?.PlatformView as Activity)?.Window is not { } platform) return;
        AndroidScreen.WhenBarsReturn(platform, () =>
        {
            SafeAreaEdges = AndroidScreen.EdgesFor(full: false);
            _bridge.ScreenChanged(false);
        });
    }

    /// <summary>contracts/app-bridge.md § Back.</summary>
    protected override bool OnBackButtonPressed()
    {
        _ = GoBackAsync();
        return true;
    }

    private async Task GoBackAsync()
    {
        try
        {
            if (await _bridge.BackAsync()) return;
            if (_web.Handler?.PlatformView is AWebView view && view.CanGoBack()) view.GoBack();
            else (Window?.Handler?.PlatformView as Activity)?.MoveTaskToBack(true);
        }
        catch (Exception)
        {
            // The app is closing
        }
    }

    /// <summary>MAUI's, which serves the app's files, and what WebView2 does with events on Windows.</summary>
    private sealed class Client(StudioPage page, HybridWebViewHandler handler, AppFilesInterface? files) : MauiHybridWebViewClient(handler)
    {
        public override void OnPageStarted(AWebView? view, string? url, Android.Graphics.Bitmap? favicon)
        {
            files?.PageStarted(url);
            base.OnPageStarted(view, url, favicon);
        }

        public override bool ShouldOverrideUrlLoading(AWebView? view, IWebResourceRequest? request) =>
            !(Uri.TryCreate(request?.Url?.ToString(), UriKind.Absolute, out var address) && PageAddresses.IsOwn(address));

        /// <summary>Android ended the program behind the web view. Without an answer it would end the app, too.</summary>
        public override bool OnRenderProcessGone(AWebView? view, RenderProcessGoneDetail? detail)
        {
            page.Dispatcher.Dispatch(page.Restart);
            return true;
        }
    }
}
