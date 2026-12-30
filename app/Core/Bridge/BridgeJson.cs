using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;

namespace BrainHarness.App.Bridge;

/// <summary>Messages as JSON texts.</summary>
public static class BridgeJson
{
    /// <summary>The message, or null when it is unknown or broken.</summary>
    public static PageMessage? Read(string text)
    {
        try
        {
            using var json = JsonDocument.Parse(text);
            var root = json.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("t", out var t) || t.ValueKind != JsonValueKind.String) return null;
            var known = BridgeJsonContext.Default;
            JsonTypeInfo? type = t.GetString() switch
            {
                "ready" => known.Ready,
                "mic.start" => known.MicStart,
                "mic.pause" => known.MicPause,
                "mic.resume" => known.MicResume,
                "mic.stop" => known.MicStop,
                "file.start" => known.FileStart,
                "file.piece" => known.FilePiece,
                "file.end" => known.FileEnd,
                "file.cancel" => known.FileCancel,
                "copy" => known.Copy,
                "pick" => known.Pick,
                "screen" => known.SetScreen,
                "awake" => known.Awake,
                "back.done" => known.BackDone,
                _ => null,
            };
            return type is null ? null : (PageMessage?)root.Deserialize(type);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static string Write(AppMessage message) => JsonSerializer.Serialize(message, message.GetType(), BridgeJsonContext.Default);
}

/// <summary>Generated when compiling, because the Android app is trimmed.</summary>
[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    RespectNullableAnnotations = true,
    RespectRequiredConstructorParameters = true)]
[JsonSerializable(typeof(Ready))]
[JsonSerializable(typeof(MicStart))]
[JsonSerializable(typeof(MicPause))]
[JsonSerializable(typeof(MicResume))]
[JsonSerializable(typeof(MicStop))]
[JsonSerializable(typeof(FileStart))]
[JsonSerializable(typeof(FilePiece))]
[JsonSerializable(typeof(FileEnd))]
[JsonSerializable(typeof(FileCancel))]
[JsonSerializable(typeof(Copy))]
[JsonSerializable(typeof(Pick))]
[JsonSerializable(typeof(SetScreen))]
[JsonSerializable(typeof(Awake))]
[JsonSerializable(typeof(BackDone))]
[JsonSerializable(typeof(Hello))]
[JsonSerializable(typeof(MicState))]
[JsonSerializable(typeof(MicSpectra))]
[JsonSerializable(typeof(FileNext))]
[JsonSerializable(typeof(Done))]
[JsonSerializable(typeof(ScreenIs))]
[JsonSerializable(typeof(Back))]
internal sealed partial class BridgeJsonContext : JsonSerializerContext;
