using System.Text.Json.Serialization;

namespace BrainHarness.App.Bridge;

// Every message of specs/008-csharp-maui/contracts/app-bridge.md. An example of each is in app/bridge-examples.json.

/// <summary>From the page to the app.</summary>
public abstract record PageMessage;

public sealed record Ready : PageMessage;

public sealed record MicStart(long Session) : PageMessage;
public sealed record MicPause(long Session) : PageMessage;
public sealed record MicResume(long Session) : PageMessage;
public sealed record MicStop(long Session) : PageMessage;

public sealed record FileStart(long Id, string Name, string Type, long Size) : PageMessage;
/// <param name="Data">Base64.</param>
public sealed record FilePiece(long Id, int Index, string Data) : PageMessage;
public sealed record FileEnd(long Id) : PageMessage;
public sealed record FileCancel(long Id) : PageMessage;

public sealed record Copy(long Id, string Text) : PageMessage;
public sealed record Pick(long Id) : PageMessage;
public sealed record SetScreen(bool Full) : PageMessage;
public sealed record Awake(bool On) : PageMessage;
public sealed record BackDone(long Id, bool Handled) : PageMessage;

/// <summary>From the app to the page. Fields that are null are left out.</summary>
public abstract record AppMessage([property: JsonPropertyOrder(-1)] string T);

/// <param name="Platform">"windows", "android", "mac" or "ios", which is the iPad too.</param>
public sealed record Hello(string Platform, string Version) : AppMessage("hello");

/// <param name="State">"on", with <paramref name="Config"/>; "paused", with <paramref name="Why"/>; "failed", with <paramref name="Code"/>.</param>
/// <param name="Why">"asked" or "hidden".</param>
/// <param name="Code">One of <see cref="Listening.MicrophoneProblem"/>.</param>
public sealed record MicState(long Session, string State, SpectrumConfig? Config = null, string? Why = null, string? Code = null) : AppMessage("mic.state");

public sealed record SpectrumConfig(int SampleRate, int FftSize, int HopSize, int Bins);

/// <param name="First">Number of the first spectrum.</param>
/// <param name="Hops">Analysed in this session so far.</param>
/// <param name="At">When the last sample of the last spectrum was captured, in milliseconds since 1970.</param>
/// <param name="Data">Count × bins values: float32, little-endian, in base64url.</param>
public sealed record MicSpectra(long Session, long First, int Count, long Hops, double At, string Data) : AppMessage("mic.spectra");

public sealed record FileNext(long Id, int Index) : AppMessage("file.next");

public sealed record Done(long Id, bool Ok, string? Where = null, string? Name = null, string? Text = null, string? Error = null) : AppMessage("done")
{
    public static Done Failed(long id, string error) => new(id, false, Error: error);
}

public sealed record ScreenIs(bool Full) : AppMessage("screen");
public sealed record Back(long Id) : AppMessage("back");
