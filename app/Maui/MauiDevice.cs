using BrainHarness.App.Bridge;

namespace BrainHarness.App;

/// <summary>What the page can ask of the system. Everything runs on the UI thread.</summary>
internal sealed partial class MauiDevice(StudioPage page) : IDevice
{
#if WINDOWS
    public string Platform => "windows";
#else
    public string Platform => "android";
#endif

    public string Version => AppInfo.VersionString;

    public Task CopyAsync(string text) => OnPage(() => Clipboard.SetTextAsync(text));

    public Task<PickedFile?> PickAsync() => OnPage<PickedFile?>(async () =>
    {
        var file = await FilePicker.PickAsync(new PickOptions { PickerTitle = "Choose a settings file", FileTypes = SettingsFiles });
        return file is null ? null : new PickedFile(file.FileName, await file.OpenReadAsync());
    });

    public Task<bool> SetFullScreenAsync(bool full) => OnPage(() => Task.FromResult(SetFullScreen(full)));

    public Task KeepAwakeAsync(bool on) => OnPage(() =>
    {
        DeviceDisplay.KeepScreenOn = on;
        return Task.CompletedTask;
    });

    /// <returns>Whether full screen is on now.</returns>
    private partial bool SetFullScreen(bool full);

    private static partial FilePickerFileType SettingsFiles { get; }

    private Task OnPage(Func<Task> work) => page.Dispatcher.DispatchAsync(work);
    private Task<T> OnPage<T>(Func<Task<T>> work) => page.Dispatcher.DispatchAsync(work);
}
