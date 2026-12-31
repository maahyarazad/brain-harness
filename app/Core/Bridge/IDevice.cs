namespace BrainHarness.App.Bridge;

/// <summary>What the page can ask of the system. The calls come on any thread, and all of them may fail.</summary>
public interface IDevice
{
    /// <summary>"windows", "android", "mac" or "ios", which is the iPad too.</summary>
    string Platform { get; }

    /// <summary>The app's version.</summary>
    string Version { get; }

    Task CopyAsync(string text);

    /// <summary>Lets the person choose a settings file. Null when they chose none.</summary>
    Task<PickedFile?> PickAsync();

    /// <returns>Whether full screen is on now.</returns>
    Task<bool> SetFullScreenAsync(bool full);

    /// <summary>Keeps the screen on, or lets it sleep.</summary>
    Task KeepAwakeAsync(bool on);
}

/// <param name="Content">Closed by the bridge.</param>
public sealed record PickedFile(string Name, Stream Content);
