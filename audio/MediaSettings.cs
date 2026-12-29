using System.Text.Json;
using System.Text.Json.Serialization;

namespace BrainHarness.Audio;

/// <summary>
/// Every sound setting, read from server/media.config.jsonc by the server and by the apps. What each one means is
/// written in that file; the rules are in specs/008-csharp-maui/data-model.md § 1.
/// </summary>
public sealed record MediaSettings
{
    public const string FileName = "media.config.jsonc";

    public required InputSettings Input { get; init; }
    public required FftSettings Fft { get; init; }
    public required FfmpegSettings Ffmpeg { get; init; }
    public required LimitSettings Limits { get; init; }
    public required AppSettings App { get; init; }
    [JsonInclude, JsonExtensionData] internal Dictionary<string, JsonElement>? Unknown { get; init; }

    /// <summary>Values per spectrum.</summary>
    [JsonIgnore] public int Bins => Fft.Size / 2 + 1;

    /// <summary>Bytes of one spectrum on /fft.</summary>
    [JsonIgnore] public int FrameBytes => Bins * Input.BytesPerSample;

    /// <exception cref="InvalidOperationException">A setting is missing, unknown or wrong. The message names it.</exception>
    public static MediaSettings Load(string path) => Parse(File.ReadAllText(path));

    /// <inheritdoc cref="Load"/>
    public static MediaSettings Parse(string json)
    {
        MediaSettings settings;
        try
        {
            settings = JsonSerializer.Deserialize(json, MediaSettingsJson.Default.MediaSettings) ?? throw new JsonException("the file is empty");
        }
        catch (JsonException e)
        {
            var place = e.Path is { Length: > 2 } path ? $"{path[2..]}: " : "";
            throw new InvalidOperationException($"{FileName}: {place}{e.Message}", e);
        }
        settings.Check();
        return settings;
    }

    private void Check()
    {
        NoUnknown("", Unknown);
        NoUnknown("input.", Input.Unknown);
        NoUnknown("fft.", Fft.Unknown);
        NoUnknown("ffmpeg.", Ffmpeg.Unknown);
        NoUnknown("limits.", Limits.Unknown);
        NoUnknown("app.", App.Unknown);

        InRange("input.sampleRate", Input.SampleRate, 8000, 192000);
        Only("input.channels", Input.Channels, 1);
        Only("input.sampleFormat", Input.SampleFormat, "f32le");
        Only("input.bytesPerSample", Input.BytesPerSample, 4);
        if (!int.IsPow2(Fft.Size) || Fft.Size is < 64 or > 65536 || Fft.Hop != Fft.Size / 2)
            throw Wrong($"fft.size must be a power of two from 64 to 65536, and fft.hop half of it (got {Fft.Size} and {Fft.Hop})");
        Only("fft.window", Fft.Window, "hann");
        Only("fft.magnitude", Fft.Magnitude, "raw");
        if (string.IsNullOrWhiteSpace(Ffmpeg.Program)) throw Wrong("ffmpeg.program must not be empty (got \"\")");
        InRange("limits.maxConnections", Limits.MaxConnections, 1, 1000);
        InRange("limits.idleTimeoutMs", Limits.IdleTimeoutMs, 1000, 86400000);
        MoreThanZero("limits.maxMessageBytes", Limits.MaxMessageBytes);
        MoreThanZero("limits.maxBufferedBytes", Limits.MaxBufferedBytes);
        InRange("app.androidMicrophoneRate", App.AndroidMicrophoneRate, 8000, 192000);
    }

    private static InvalidOperationException Wrong(string text) => new($"{FileName}: {text}");

    private static void NoUnknown(string group, Dictionary<string, JsonElement>? unknown)
    {
        if (unknown?.Keys.FirstOrDefault() is { } name) throw Wrong($"there is no setting \"{group}{name}\"");
    }

    private static void InRange(string name, int value, int min, int max)
    {
        if (value < min || value > max) throw Wrong($"{name} must be a whole number from {min} to {max} (got {value})");
    }

    private static void MoreThanZero(string name, int value)
    {
        if (value <= 0) throw Wrong($"{name} must be more than 0 (got {value})");
    }

    private static void Only(string name, int value, int allowed)
    {
        if (value != allowed) throw Wrong($"{name} must be {allowed} (got {value})");
    }

    private static void Only(string name, string value, string allowed)
    {
        if (value != allowed) throw Wrong($"{name} must be \"{allowed}\" (got \"{value}\")");
    }
}

public sealed record InputSettings
{
    public required int SampleRate { get; init; }
    public required int Channels { get; init; }
    public required string SampleFormat { get; init; }
    public required int BytesPerSample { get; init; }
    [JsonInclude, JsonExtensionData] internal Dictionary<string, JsonElement>? Unknown { get; init; }
}

public sealed record FftSettings
{
    public required int Size { get; init; }
    public required int Hop { get; init; }
    public required string Window { get; init; }
    public required string Magnitude { get; init; }
    [JsonInclude, JsonExtensionData] internal Dictionary<string, JsonElement>? Unknown { get; init; }
}

public sealed record FfmpegSettings
{
    public required string Program { get; init; }
    public required string LogLevel { get; init; }
    public required IReadOnlyList<string> InputFlags { get; init; }
    public required IReadOnlyList<string> OutputFlags { get; init; }
    [JsonInclude, JsonExtensionData] internal Dictionary<string, JsonElement>? Unknown { get; init; }
}

public sealed record LimitSettings
{
    public required int MaxConnections { get; init; }
    public required int IdleTimeoutMs { get; init; }
    public required int MaxMessageBytes { get; init; }
    public required int MaxBufferedBytes { get; init; }
    [JsonInclude, JsonExtensionData] internal Dictionary<string, JsonElement>? Unknown { get; init; }
}

public sealed record AppSettings
{
    public required int AndroidMicrophoneRate { get; init; }
    [JsonInclude, JsonExtensionData] internal Dictionary<string, JsonElement>? Unknown { get; init; }
}

/// <summary>Generated when compiling, because the Android app is trimmed.</summary>
[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    ReadCommentHandling = JsonCommentHandling.Skip,
    AllowTrailingCommas = true,
    RespectNullableAnnotations = true)]
[JsonSerializable(typeof(MediaSettings))]
internal sealed partial class MediaSettingsJson : JsonSerializerContext;
