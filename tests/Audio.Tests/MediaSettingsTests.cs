using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Audio.Tests;

public class MediaSettingsTests
{
    private static readonly string Text = File.ReadAllText(Repository.File("server/media.config.jsonc"));

    /// <summary>The real file with one piece of it changed.</summary>
    private static string ErrorWith(string old, string changed)
    {
        Assert.Contains(old, Text);
        return Assert.Throws<InvalidOperationException>(() => MediaSettings.Parse(Text.Replace(old, changed))).Message;
    }

    [Fact]
    public void The_file_gives_the_defaults()
    {
        var s = MediaSettings.Load(Repository.File("server/media.config.jsonc"));
        Assert.Equal((22050, 1, "f32le", 4), (s.Input.SampleRate, s.Input.Channels, s.Input.SampleFormat, s.Input.BytesPerSample));
        Assert.Equal((512, 256, "hann", "raw"), (s.Fft.Size, s.Fft.Hop, s.Fft.Window, s.Fft.Magnitude));
        Assert.Equal(("ffmpeg", "error"), (s.Ffmpeg.Program, s.Ffmpeg.LogLevel));
        Assert.Equal(["-fflags", "nobuffer"], s.Ffmpeg.InputFlags);
        Assert.Equal(["-flush_packets", "1"], s.Ffmpeg.OutputFlags);
        Assert.Equal((16, 60000, 65536, 131072), (s.Limits.MaxConnections, s.Limits.IdleTimeoutMs, s.Limits.MaxMessageBytes, s.Limits.MaxBufferedBytes));
        Assert.Equal(48000, s.App.AndroidMicrophoneRate);
        Assert.Equal((257, 1028), (s.Bins, s.FrameBytes));
    }

    [Theory]
    [InlineData("\"sampleRate\": 22050", "\"sampleRate\": 100", "input.sampleRate must be a whole number from 8000 to 192000 (got 100)")]
    [InlineData("\"channels\": 1", "\"channels\": 2", "input.channels must be 1 (got 2)")]
    [InlineData("\"sampleFormat\": \"f32le\"", "\"sampleFormat\": \"s16le\"", "input.sampleFormat must be \"f32le\" (got \"s16le\")")]
    [InlineData("\"bytesPerSample\": 4", "\"bytesPerSample\": 2", "input.bytesPerSample must be 4 (got 2)")]
    [InlineData("\"size\": 512", "\"size\": 500", "fft.size must be a power of two from 64 to 65536, and fft.hop half of it (got 500 and 256)")]
    [InlineData("\"size\": 512", "\"size\": 32", "fft.size must be a power of two from 64 to 65536, and fft.hop half of it (got 32 and 256)")]
    [InlineData("\"hop\": 256", "\"hop\": 128", "fft.size must be a power of two from 64 to 65536, and fft.hop half of it (got 512 and 128)")]
    [InlineData("\"window\": \"hann\"", "\"window\": \"hamming\"", "fft.window must be \"hann\" (got \"hamming\")")]
    [InlineData("\"magnitude\": \"raw\"", "\"magnitude\": \"db\"", "fft.magnitude must be \"raw\" (got \"db\")")]
    [InlineData("\"program\": \"ffmpeg\"", "\"program\": \"\"", "ffmpeg.program must not be empty (got \"\")")]
    [InlineData("\"maxConnections\": 16", "\"maxConnections\": 0", "limits.maxConnections must be a whole number from 1 to 1000 (got 0)")]
    [InlineData("\"idleTimeoutMs\": 60000", "\"idleTimeoutMs\": 10", "limits.idleTimeoutMs must be a whole number from 1000 to 86400000 (got 10)")]
    [InlineData("\"maxMessageBytes\": 65536", "\"maxMessageBytes\": 0", "limits.maxMessageBytes must be more than 0 (got 0)")]
    [InlineData("\"maxBufferedBytes\": 131072", "\"maxBufferedBytes\": -1", "limits.maxBufferedBytes must be more than 0 (got -1)")]
    [InlineData("\"androidMicrophoneRate\": 48000", "\"androidMicrophoneRate\": 1", "app.androidMicrophoneRate must be a whole number from 8000 to 192000 (got 1)")]
    [InlineData("\"hop\": 256", "\"hop\": 256, \"hopp\": 1", "there is no setting \"fft.hopp\"")]
    [InlineData("\"input\": {", "\"outputs\": 1, \"input\": {", "there is no setting \"outputs\"")]
    public void A_wrong_value_is_named(string old, string changed, string message) =>
        Assert.Equal($"media.config.jsonc: {message}", ErrorWith(old, changed));

    [Fact]
    public void A_value_of_the_wrong_kind_or_a_missing_one_is_named()
    {
        Assert.StartsWith("media.config.jsonc: input.sampleRate: ", ErrorWith("\"sampleRate\": 22050", "\"sampleRate\": \"fast\""));
        Assert.StartsWith("media.config.jsonc: input.sampleRate: ", ErrorWith("\"sampleRate\": 22050", "\"sampleRate\": 22050.5"));
        Assert.Contains("'hop'", ErrorWith("\"hop\": 256,", ""));
    }

    [Fact]
    public void Comments_and_trailing_commas_are_allowed() =>
        Assert.Equal(48000, MediaSettings.Parse(Text.Replace("\"androidMicrophoneRate\": 48000", "\"androidMicrophoneRate\": 48000, /* why not */")).App.AndroidMicrophoneRate);
}
