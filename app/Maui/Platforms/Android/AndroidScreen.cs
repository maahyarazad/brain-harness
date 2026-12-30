using Android.App;
using Android.Views;
using AndroidX.Core.View;
using AView = Android.Views.View;
using AWindow = Android.Views.Window;

namespace BrainHarness.App;

/// <summary>Full screen on Android: without the system's bars, and with the area around the camera hole.</summary>
internal sealed partial class MauiDevice
{
    // Phones do not agree on the type of a .json file
    private static partial FilePickerFileType SettingsFiles => new(new Dictionary<DevicePlatform, IEnumerable<string>>
    {
        [DevicePlatform.Android] = new[] { "application/json", "application/octet-stream", "text/plain" },
    });

    private partial bool SetFullScreen(bool full)
    {
        if ((page.Window?.Handler?.PlatformView as Activity)?.Window is not { } window) return false;
        page.SafeAreaEdges = AndroidScreen.EdgesFor(full);
        AndroidScreen.Set(window, full);
        return full;
    }
}

internal static class AndroidScreen
{
    /// <summary>Otherwise the page stays clear of the bars, the camera hole and the keyboard.</summary>
    public static SafeAreaEdges EdgesFor(bool full) => full ? SafeAreaEdges.None : SafeAreaEdges.All;

    public static void Set(AWindow window, bool full)
    {
        if (OperatingSystem.IsAndroidVersionAtLeast(28) && window.Attributes is { } attributes)
        {
            attributes.LayoutInDisplayCutoutMode = full ? LayoutInDisplayCutoutMode.ShortEdges : LayoutInDisplayCutoutMode.Default;
            window.Attributes = attributes;
        }
        var bars = WindowCompat.GetInsetsController(window, window.DecorView)!;
        if (full)
        {
            // A swipe from the edge shows them for a moment
            bars.SystemBarsBehavior = WindowInsetsControllerCompat.BehaviorShowTransientBarsBySwipe;
            bars.Hide(WindowInsetsCompat.Type.SystemBars());
        }
        else
        {
            bars.Show(WindowInsetsCompat.Type.SystemBars());
        }
    }

    /// <summary>Tells when the bars were hidden and are back, by whatever means.</summary>
    public static void WhenBarsReturn(AWindow window, Action returned) =>
        ViewCompat.SetOnApplyWindowInsetsListener(window.DecorView, new BarsListener(returned));

    private sealed class BarsListener(Action returned) : Java.Lang.Object, IOnApplyWindowInsetsListener
    {
        private bool _hidden;

        public WindowInsetsCompat? OnApplyWindowInsets(AView? view, WindowInsetsCompat? insets)
        {
            if (view is null || insets is null) return insets;
            var hidden = !insets.IsVisible(WindowInsetsCompat.Type.StatusBars()) && !insets.IsVisible(WindowInsetsCompat.Type.NavigationBars());
            if (_hidden && !hidden) returned();
            _hidden = hidden;
            return ViewCompat.OnApplyWindowInsets(view, insets);
        }
    }
}
