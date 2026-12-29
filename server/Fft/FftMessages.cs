using System.Text.Json;
using System.Text.Json.Nodes;
using BrainHarness.Audio;

namespace BrainHarness.Server.Fft;

/// <summary>The text messages on /fft (specs/006-sync-audio-visual/contracts/fft-websocket.md).</summary>
internal static class FftMessages
{
    public static byte[] Config(MediaSettings media, string format) => Bytes(new JsonObject
    {
        ["type"] = "config",
        ["sampleRate"] = media.Input.SampleRate,
        ["fftSize"] = media.Fft.Size,
        ["hopSize"] = media.Fft.Hop,
        ["bins"] = media.Bins,
        ["frameBytes"] = media.FrameBytes,
        ["format"] = format,
        ["window"] = media.Fft.Window,
        ["magnitude"] = media.Fft.Magnitude,
    });

    /// <summary>Spectra that a slow client could not take.</summary>
    public static byte[] OutputDropped(long frames) => Bytes(new JsonObject { ["type"] = "drop", ["where"] = "output", ["frames"] = frames });

    /// <summary>Sound that ffmpeg could not take.</summary>
    public static byte[] InputDropped(int bytes) => Bytes(new JsonObject { ["type"] = "drop", ["where"] = "input", ["bytes"] = bytes });

    private static byte[] Bytes(JsonObject message) => JsonSerializer.SerializeToUtf8Bytes(message);
}
