using Android.App;
using Android.Content.PM;
using Android.OS;

namespace BrainHarness.App;

/// <summary>The app's window on Android. Its name is fixed, so that app/checks/android.mjs can start it.</summary>
[Activity(
    Name = "space.visualizationplayground.studio.MainActivity",
    Theme = "@style/Maui.SplashTheme",
    MainLauncher = true,
    LaunchMode = LaunchMode.SingleTop,
    // Turning the phone, dividing the screen or connecting a keyboard must not start the studio again
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode | ConfigChanges.ScreenLayout |
        ConfigChanges.SmallestScreenSize | ConfigChanges.Density | ConfigChanges.Keyboard | ConfigChanges.KeyboardHidden | ConfigChanges.Navigation)]
public sealed class MainActivity : MauiAppCompatActivity
{
#if CHECKS
    protected override void OnCreate(Bundle? savedInstanceState)
    {
        var intent = Intent;
        CheckMode.Read = name => intent?.GetStringExtra(name);
        GetExternalFilesDir(null)?.Dispose(); // Android makes the folder for BH_FILES only when it is asked for it
        base.OnCreate(savedInstanceState);
    }
#endif
}
