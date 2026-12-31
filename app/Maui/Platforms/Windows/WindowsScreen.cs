using BrainHarness.App.Screen;
using Microsoft.Maui.Platform;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml.Media;
using FrameworkElement = Microsoft.UI.Xaml.FrameworkElement;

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

    /// <summary>Moves a new window until all of it can be seen.</summary>
    public static void KeepOnScreen(AppWindow window)
    {
        var (area, at, size) = (DisplayArea.GetFromWindowId(window.Id, DisplayAreaFallback.Nearest).WorkArea, window.Position, window.Size);
        var now = new WindowPlace(at.X, at.Y, size.Width, size.Height);
        var place = now.Within(new WindowPlace(area.X, area.Y, area.Width, area.Height));
        if (place != now) window.MoveAndResize(new Windows.Graphics.RectInt32(place.X, place.Y, place.Width, place.Height));
    }

    /// <summary>
    /// Makes the content as large as the window, after WinUI's own turn. When a window was in full screen and is minimised,
    /// WinUI gives its content that small size and does not correct it when the window comes back: it would be empty.
    /// </summary>
    public static void FillSoon(Microsoft.UI.Xaml.Window window) => window.DispatcherQueue.TryEnqueue(DispatcherQueuePriority.Low, () =>
    {
        if (window.Content?.XamlRoot?.Size is not { Width: > 0, Height: > 0 } size) return;
        // The elements around the content, which WinUI makes, have a fixed size
        for (var element = VisualTreeHelper.GetParent(window.Content); element is not null; element = VisualTreeHelper.GetParent(element))
        {
            if (element is not FrameworkElement { Width: >= 0 } fixedSize) continue;
            if (Math.Abs(fixedSize.Width - size.Width) < 1 && Math.Abs(fixedSize.Height - size.Height) < 1) continue;
            fixedSize.Width = size.Width;
            fixedSize.Height = size.Height;
        }
    });
}
