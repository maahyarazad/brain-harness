using BrainHarness.App.Bridge;
using BrainHarness.App.Files;
using BrainHarness.App.Listening;
using BrainHarness.Audio;
using Microsoft.Maui.Platform;
using Microsoft.Web.WebView2.Core;

namespace BrainHarness.App;

/// <summary>The studio's page on Windows: WebView2 without a browser's extras, and nothing from outside.</summary>
public sealed partial class StudioPage
{
    /// <summary>The page keeps its saved visualizations here.</summary>
    private static readonly string WebData =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Visualization Playground");

    public static partial (string Text, Uri Address)? Problem()
    {
        try
        {
            if (!string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString())) return null;
        }
        catch
        {
            // It throws when there is none
        }
        return ("This app needs the WebView2 Runtime from Microsoft, which is part of Windows 11 but missing on this computer. " +
                "Install the \"Evergreen Bootstrapper\", then start the app again.",
            new Uri("https://developer.microsoft.com/microsoft-edge/webview2/"));
    }

    private static partial IMicrophone CreateMicrophone(MediaSettings settings) => new WasapiMicrophone();

    private static partial IFileSaver CreateSaver() => new FolderFileSaver(WindowsFolders.For);

    partial void Prepare(HybridWebView web)
    {
        web.WebViewInitializing += (_, e) => e.PlatformArgs!.UserDataFolder = WebData;
        web.WebViewInitialized += (_, e) => Protect(e.PlatformArgs!.Sender);
    }

    private void Protect(CoreWebView2 view)
    {
#if !DEBUG
        // Reload, print, "Save as" and so on belong to a browser. Copy, paste and undo stay
        view.Settings.AreDefaultContextMenusEnabled = false;
        view.Settings.AreBrowserAcceleratorKeysEnabled = false;
#endif
        view.Settings.IsStatusBarEnabled = false;
        view.Settings.IsGeneralAutofillEnabled = false;
        view.Settings.IsPasswordAutosaveEnabled = false;
        view.Settings.IsReputationCheckingRequired = false; // it would ask Microsoft about the app's own page

        view.NavigationStarting += (_, e) => e.Cancel = !IsOwn(e.Uri);
        view.FrameNavigationStarting += (_, e) => e.Cancel = !IsOwn(e.Uri);
        view.NewWindowRequested += (_, e) => e.Handled = true; // no window is opened
        view.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny; // the app listens, not the page
        view.DownloadStarting += (_, e) => e.Cancel = true; // files go through the bridge
        view.ProcessFailed += (_, e) =>
        {
            if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited)
                Dispatcher.Dispatch(Restart);
        };
    }

    private static bool IsOwn(string address) => Uri.TryCreate(address, UriKind.Absolute, out var uri) && PageAddresses.IsOwn(uri);

    partial void Watch(Window window)
    {
        var platform = (Microsoft.UI.Xaml.Window)window.Handler!.PlatformView!;
        platform.VisibilityChanged += (_, e) => _bridge.SetVisible(e.Visible); // false while it is minimised
        // Also when the page notices it first
        platform.SizeChanged += (_, _) => WindowsScreen.FillSoon(platform);
        SizeChanged += (_, _) => WindowsScreen.FillSoon(platform);
        var appWindow = platform.GetAppWindow()!;
        WindowsScreen.KeepOnScreen(appWindow);
        appWindow.Changed += (sender, e) =>
        {
            if (e.DidPresenterChange) _bridge.ScreenChanged(WindowsScreen.IsFull(sender));
        };
    }
}
