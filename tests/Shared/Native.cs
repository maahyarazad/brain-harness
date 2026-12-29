using System.Diagnostics;
using BrainHarness.Audio;
using Xunit;

namespace BrainHarness.Tests;

/// <summary>
/// Tests that need FFTW or ffmpeg are skipped where it is missing, and fail when REQUIRE_NATIVE=1 (on GitHub), so that a
/// missing tool is not mistaken for a passing test.
/// </summary>
internal static class Native
{
    private static readonly Lazy<string?> Ffmpeg = new(() =>
    {
        try
        {
            using var process = Process.Start(new ProcessStartInfo(FfmpegProgram, "-version") { RedirectStandardOutput = true, RedirectStandardError = true })!;
            process.StandardOutput.ReadToEnd();
            process.WaitForExit();
            return process.ExitCode == 0 ? null : $"ffmpeg ended with {process.ExitCode}";
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            return "ffmpeg is not installed";
        }
    });

    public static string FfmpegProgram => Environment.GetEnvironmentVariable("FFMPEG_BIN") is { Length: > 0 } program ? program : "ffmpeg";

    public static void NeedsFftw() => Needs(Analyzers.Problem());

    public static void NeedsFfmpeg() => Needs(Ffmpeg.Value);

    private static void Needs(string? problem)
    {
        if (problem is null) return;
        if (Environment.GetEnvironmentVariable("REQUIRE_NATIVE") == "1") Assert.Fail($"REQUIRE_NATIVE=1, but {problem}");
        Assert.Skip(problem);
    }
}
