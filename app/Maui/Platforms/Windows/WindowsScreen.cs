using Microsoft.Maui.Platform;
using Microsoft.UI.Windowing;

namespace BrainHarness.App;

/// <summary>Full screen on Windows: a window without a frame, title bar and taskbar.</summary>
internal sealed partial class MauiDevice
{
    private static partial FilePickerFileType SettingsFiles =>
        new(new Dictionary<DevicePlatform, IEnumerable<string>> { [DevicePlatform.WinUI] = new[] { ".json" } });

    private partial bool SetFullScreen(bool full)
    {
        if (WindowsScreen.Of(page.Window) is not { } window) return false;
        if (WindowsScreen.IsFull(window) != full) window.SetPresenter(full ? AppWindowPresenterKind.FullScreen : AppWindowPresenterKind.Default);
        return WindowsScreen.IsFull(window);
    }
}

internal static class WindowsScreen
{
    public static AppWindow? Of(Window? window) => (window?.Handler?.PlatformView as Microsoft.UI.Xaml.Window)?.GetAppWindow();

    public static bool IsFull(AppWindow window) => window.Presenter.Kind == AppWindowPresenterKind.FullScreen;
}
