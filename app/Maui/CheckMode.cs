#if CHECKS
using System.Globalization;
using BrainHarness.App.Bridge;
using BrainHarness.App.Files;
using BrainHarness.App.Listening;
using BrainHarness.Tests;

namespace BrainHarness.App;

/// <summary>
/// For the scripts in app/checks/ (research R24): a tone in place of the microphone, and a folder in place of the person's
/// own. Not in Release builds; tests/App.Tests/ReleaseTests.cs and app/checks/package.mjs look for the names of the variables there.
/// </summary>
internal static class CheckMode
{
    public const string Tone = "BH_TONE";
    public const string Files = "BH_FILES";

    /// <summary>A variable of the environment. Android gets them from the command that starts the app.</summary>
    public static Func<string, string?> Read { get; set; } = Environment.GetEnvironmentVariable;

    public static void Replace(ref IMicrophone microphone, ref IFileSaver saver, ref IDevice device)
    {
        if (Read(Tone) is { Length: > 0 } tone)
        {
            microphone = tone == "signal"
                ? new ToneMicrophone(22050, TestSignal.Create())
                : new ToneMicrophone(48000, double.Parse(tone, CultureInfo.InvariantCulture));
        }
        if (Read(Files) is { Length: > 0 } folder)
        {
            saver = new FolderFileSaver(_ => new SaveFolder(folder, "the check's folder"));
            device = new CheckDevice(device, folder);
        }
    }

    /// <summary>The person's clipboard and the system's file picker are left alone: both are files in the folder.</summary>
    private sealed class CheckDevice(IDevice real, string folder) : IDevice
    {
        public string Platform => real.Platform;
        public string Version => real.Version;

        public Task CopyAsync(string text) => File.WriteAllTextAsync(Path.Combine(folder, "clipboard.txt"), text);

        public Task<PickedFile?> PickAsync()
        {
            var path = Path.Combine(folder, "pick.json");
            return Task.FromResult(File.Exists(path) ? new PickedFile("pick.json", File.OpenRead(path)) : null);
        }

        public Task<bool> SetFullScreenAsync(bool full) => real.SetFullScreenAsync(full);
        public Task KeepAwakeAsync(bool on) => real.KeepAwakeAsync(on);
    }
}
#endif
