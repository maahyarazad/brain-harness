namespace BrainHarness.App.Listening;

/// <summary>The system's microphone. Its calls never overlap: one start, then one stop, and so on.</summary>
public interface IMicrophone
{
    /// <summary>
    /// Opens the microphone, asking the person for permission if needed. Afterwards, or already before this returns, the
    /// listener gets the sound, on any thread but one block after the other.
    /// </summary>
    /// <exception cref="MicrophoneException">It cannot be opened. Then there is nothing to stop.</exception>
    /// <exception cref="OperationCanceledException">Nobody waits for it any more. Then there is nothing to stop.</exception>
    Task StartAsync(IMicrophoneListener listener, CancellationToken cancel);

    /// <summary>Closes it, so that the system shows no microphone sign.</summary>
    Task StopAsync();
}

public interface IMicrophoneListener
{
    /// <param name="mono">One channel, from -1 to 1. Only valid during the call.</param>
    /// <param name="lastSampleAt">When the last of them was captured, in milliseconds since 1970.</param>
    void OnSamples(ReadOnlySpan<float> mono, int sampleRate, double lastSampleAt);

    /// <summary>The microphone stopped working. It is still to be closed.</summary>
    /// <param name="code">One of <see cref="MicrophoneProblem"/>.</param>
    void OnFailed(string code);
}

/// <summary>The codes of contracts/app-bridge.md § Listening.</summary>
public static class MicrophoneProblem
{
    public const string Denied = "mic-denied";
    public const string Missing = "mic-missing";
    /// <summary>Another program holds it.</summary>
    public const string Busy = "busy";
    /// <summary>It stopped working.</summary>
    public const string Lost = "lost";
    /// <summary>The sound analysis is missing or broken.</summary>
    public const string Unreachable = "unreachable";

    /// <summary>What an error of Windows' sound system means for the person.</summary>
    public static string OfWindows(Exception error) => unchecked((uint)error.HResult) switch
    {
        0x80070005 => Denied, // E_ACCESSDENIED: the switch for desktop apps in Windows' settings
        0x80070490 => Missing, // ERROR_NOT_FOUND: there is no default microphone
        0x8889000A => Busy, // AUDCLNT_E_DEVICE_IN_USE
        _ => Lost,
    };
}

/// <param name="code">One of <see cref="MicrophoneProblem"/>.</param>
public sealed class MicrophoneException(string code, Exception? inner = null) : Exception($"The microphone cannot be used: {code}", inner)
{
    public string Code { get; } = code;
}
