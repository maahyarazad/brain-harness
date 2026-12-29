using BrainHarness.Audio;
using BrainHarness.Server.Tests.Helpers;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Server.Tests;

public class SelfCheckTests
{
    private static (int Code, string[] Lines) Check(ServerOptions options)
    {
        var output = new StringWriter();
        var code = SelfCheck.Run(options, output);
        return (code, output.ToString().ReplaceLineEndings("\n").TrimEnd('\n').Split('\n'));
    }

    private static ServerOptions Options => TestServer.Options with
    {
        Port = 3000,
        ApiKey = "secret-value",
        Media = TestServer.Options.Media with { Ffmpeg = TestServer.Options.Media.Ffmpeg with { Program = Native.FfmpegProgram } },
    };

    [Fact]
    public void Everything_is_there()
    {
        Native.NeedsFftw();
        Native.NeedsFfmpeg();
        var (code, lines) = Check(Options);
        Assert.Equal("Sound:   22050 Hz, window 512, hop 256 (86.1 spectra a second, 257 values)", lines[0]);
        Assert.Equal($"FFT:     {Analyzers.Describe()}", lines[1]);
        Assert.Matches(@"^ffmpeg:  ffmpeg \S+ \(.+\)$", lines[2]);
        Assert.Equal("Limits:  16 connections, 60 s idle, 65536 bytes a message, 131072 bytes waiting", lines[3]);
        Assert.Equal($"Website: {Options.WebRoot} (index.html found)", lines[4]);
        Assert.Equal("Claude:  claude-sonnet-5-5, key set", lines[5]);
        Assert.Equal("Listens: 127.0.0.1:3000", lines[6]);
        Assert.Equal(7, lines.Length);
        Assert.Equal(0, code);
    }

    [Fact]
    public void What_is_missing_is_named_and_the_code_is_1()
    {
        var (code, lines) = Check(Options with
        {
            WebRoot = "/nowhere",
            ApiKey = null,
            Media = Options.Media with { Ffmpeg = Options.Media.Ffmpeg with { Program = "no-such-ffmpeg" } },
            FromEnvironment = new HashSet<string> { "FFMPEG_BIN", "WEB_ROOT", "PORT" },
        });
        Assert.Equal(1, code);
        Assert.Contains("ffmpeg:  not found (no-such-ffmpeg) (env)", lines);
        Assert.Contains("Website: /nowhere (env) (index.html missing)", lines);
        Assert.Contains("Claude:  claude-sonnet-5-5, no key", lines);
        Assert.Contains("Listens: 127.0.0.1:3000 (env)", lines);
        Assert.Contains(lines, line => line.StartsWith("Problem: ffmpeg was not found"));
        Assert.Contains(lines, line => line.StartsWith("Problem: The website was not found"));
    }

    [Fact]
    public void The_key_is_never_shown() => Assert.DoesNotContain("secret-value", string.Join('\n', Check(Options).Lines));
}
