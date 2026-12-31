using System.Globalization;
using BrainHarness.Audio;

namespace BrainHarness.Server;

/// <summary>
/// The server's settings (specs/008-csharp-maui/data-model.md § 2): the real environment, then server/.env, then the
/// default. An empty value counts as not set.
/// </summary>
internal sealed record ServerOptions
{
    /// <summary>Never logged or shown.</summary>
    public string? ApiKey { get; init; }
    public string Model { get; init; } = "claude-sonnet-5-5";
    public int Port { get; init; } = 3000;
    public string Host { get; init; } = "127.0.0.1";
    /// <summary>Other websites that may use the API from a browser, without trailing slashes.</summary>
    public IReadOnlyList<string> CorsOrigins { get; init; } = [];
    /// <summary>The built web client.</summary>
    public required string WebRoot { get; init; }
    /// <summary>Files the server owns: the loading screen's scripts.</summary>
    public required string PublicDir { get; init; }
    public required MediaSettings Media { get; init; }
    /// <summary>The names that the environment or .env set.</summary>
    public IReadOnlySet<string> FromEnvironment { get; init; } = new HashSet<string>();

    /// <summary>The working folder when it holds media.config.jsonc (in development), else the program's own folder.</summary>
    public static string FindServerFolder(string workingFolder) =>
        File.Exists(Path.Combine(workingFolder, MediaSettings.FileName)) ? workingFolder : AppContext.BaseDirectory;

    /// <exception cref="InvalidOperationException">A value is wrong. The message names it.</exception>
    public static ServerOptions Load(string serverFolder, Func<string, string?> environment)
    {
        var file = DotEnv.Read(Path.Combine(serverFolder, ".env"));
        HashSet<string> set = [];

        string? Text(string name)
        {
            var value = environment(name) is { Length: > 0 } real ? real : file.GetValueOrDefault(name);
            if (string.IsNullOrEmpty(value)) return null;
            set.Add(name);
            return value;
        }

        int Number(string name, int fallback, int min, int max)
        {
            if (Text(name) is not { } text) return fallback;
            return int.TryParse(text.Trim(), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var n) && n >= min && n <= max
                ? n
                : throw new InvalidOperationException($"{name} must be a whole number from {min} to {max} (got \"{text}\")");
        }

        var media = MediaSettings.Load(Path.Combine(serverFolder, MediaSettings.FileName));
        return new ServerOptions
        {
            ApiKey = Text("ANTHROPIC_API_KEY"),
            Model = Text("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5",
            Port = Number("PORT", 3000, 0, 65535),
            Host = Text("HOST") ?? "127.0.0.1",
            CorsOrigins = [.. (Text("CORS_ORIGIN") ?? "").Split(',').Select(origin => origin.Trim().TrimEnd('/')).Where(origin => origin != "")],
            WebRoot = Path.GetFullPath(Text("WEB_ROOT") ?? "../web-client/dist", serverFolder),
            PublicDir = Path.Combine(serverFolder, "public"),
            Media = media with
            {
                Input = media.Input with { SampleRate = Number("SAMPLE_RATE", media.Input.SampleRate, 8000, 192000) },
                Ffmpeg = media.Ffmpeg with { Program = Text("FFMPEG_BIN") ?? media.Ffmpeg.Program },
                Limits = media.Limits with
                {
                    MaxConnections = Number("MAX_CONNECTIONS", media.Limits.MaxConnections, 1, 1000),
                    IdleTimeoutMs = Number("IDLE_TIMEOUT_MS", media.Limits.IdleTimeoutMs, 1000, 86400000),
                },
            },
            FromEnvironment = set,
        };
    }

    /// <summary>Without the key, so that logging the settings by mistake does not show it.</summary>
    public override string ToString() => $"{nameof(ServerOptions)} ({Host}:{Port})";
}
