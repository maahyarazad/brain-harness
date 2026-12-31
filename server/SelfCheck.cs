using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;
using BrainHarness.Audio;

namespace BrainHarness.Server;

/// <summary>BrainHarness.Server --check: the settings in effect, and whether everything needed is there.</summary>
internal static partial class SelfCheck
{
    /// <returns>The exit code: 0 when FFTW, ffmpeg and the website were found.</returns>
    public static int Run(ServerOptions options, TextWriter output)
    {
        List<string> problems = [];
        string Env(string name) => options.FromEnvironment.Contains(name) ? " (env)" : "";
        var (media, limits) = (options.Media, options.Media.Limits);

        var perSecond = ((double)media.Input.SampleRate / media.Fft.Hop).ToString("F1", CultureInfo.InvariantCulture);
        output.WriteLine($"Sound:   {media.Input.SampleRate} Hz{Env("SAMPLE_RATE")}, window {media.Fft.Size}, hop {media.Fft.Hop} ({perSecond} spectra a second, {media.Bins} values)");

        output.WriteLine($"FFT:     {Analyzers.Describe()}");
        if (Analyzers.Problem() is not null) problems.Add("FFTW was not found. On Ubuntu: sudo apt-get install libfftw3-single3");

        var ffmpeg = FfmpegVersion(media.Ffmpeg.Program);
        output.WriteLine($"ffmpeg:  {(ffmpeg is null ? "not found" : $"ffmpeg {ffmpeg}")} ({media.Ffmpeg.Program}){Env("FFMPEG_BIN")}");
        if (ffmpeg is null) problems.Add($"ffmpeg was not found ({media.Ffmpeg.Program}). It is needed only for /fft?format=encoded.");

        output.WriteLine($"Limits:  {limits.MaxConnections} connections{Env("MAX_CONNECTIONS")}, {(limits.IdleTimeoutMs / 1000.0).ToString(CultureInfo.InvariantCulture)} s idle{Env("IDLE_TIMEOUT_MS")}, {limits.MaxMessageBytes} bytes a message, {limits.MaxBufferedBytes} bytes waiting");

        var site = File.Exists(Path.Combine(options.WebRoot, "index.html"));
        output.WriteLine($"Website: {options.WebRoot}{Env("WEB_ROOT")} (index.html {(site ? "found" : "missing")})");
        if (!site) problems.Add($"The website was not found in {options.WebRoot}. Build it with npm run build in web-client/.");

        output.WriteLine($"Claude:  {options.Model}{Env("ANTHROPIC_MODEL")}, {(string.IsNullOrEmpty(options.ApiKey) ? "no key" : "key set")}");
        output.WriteLine($"Listens: {options.Host}:{options.Port}{Env("HOST") switch { "" => Env("PORT"), var env => env }}");
        if (options.CorsOrigins.Count > 0) output.WriteLine($"CORS:    {string.Join(", ", options.CorsOrigins)} (env)");

        foreach (var problem in problems) output.WriteLine($"Problem: {problem}");
        return problems.Count == 0 ? 0 : 1;
    }

    private static string? FfmpegVersion(string program)
    {
        try
        {
            using var process = Process.Start(new ProcessStartInfo(program, "-version") { RedirectStandardOutput = true, RedirectStandardError = true })!;
            var text = process.StandardOutput.ReadToEnd();
            process.WaitForExit();
            if (process.ExitCode != 0) return null;
            return Version().Match(text) is { Success: true } match ? match.Groups[1].Value : "(unknown version)";
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException)
        {
            return null;
        }
    }

    /// <summary>"6.1.1" of "ffmpeg version 6.1.1-3ubuntu5 Copyright …".</summary>
    [GeneratedRegex(@"^ffmpeg version ([0-9][0-9.]*|\S+)")]
    private static partial Regex Version();
}
