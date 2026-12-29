using BrainHarness.Audio;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Server.Tests;

public sealed class ServerOptionsTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("server-options-").FullName;

    public ServerOptionsTests() => File.Copy(Repository.File("server/media.config.jsonc"), Path.Combine(_folder, "media.config.jsonc"));

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private ServerOptions Load(string? file = null, params (string Name, string Value)[] environment)
    {
        if (file is not null) File.WriteAllText(Path.Combine(_folder, ".env"), file);
        return ServerOptions.Load(_folder, name => environment.FirstOrDefault(e => e.Name == name).Value);
    }

    [Fact]
    public void Defaults()
    {
        var o = Load();
        Assert.Equal((null, "claude-sonnet-5-5", 3000, "127.0.0.1"), (o.ApiKey, o.Model, o.Port, o.Host));
        Assert.Empty(o.CorsOrigins);
        Assert.Equal(Path.GetFullPath(Path.Combine(_folder, "../web-client/dist")), o.WebRoot);
        Assert.Equal(Path.Combine(_folder, "public"), o.PublicDir);
        Assert.Equal((22050, "ffmpeg", 16, 60000), (o.Media.Input.SampleRate, o.Media.Ffmpeg.Program, o.Media.Limits.MaxConnections, o.Media.Limits.IdleTimeoutMs));
        Assert.Empty(o.FromEnvironment);
    }

    [Fact]
    public void The_environment_wins_over_the_file_and_the_file_over_the_default()
    {
        var o = Load("PORT=4000\nHOST=0.0.0.0\nMAX_CONNECTIONS=3\nANTHROPIC_MODEL=\nWEB_ROOT=site\nFFT_BIN=/opt/fft\n", ("PORT", "5000"), ("HOST", ""), ("SAMPLE_RATE", "48000"), ("IDLE_TIMEOUT_MS", "5000"), ("FFMPEG_BIN", "/usr/bin/ffmpeg"));
        Assert.Equal((5000, "0.0.0.0", "claude-sonnet-5-5"), (o.Port, o.Host, o.Model)); // empty counts as not set
        Assert.Equal((48000, 3, 5000, "/usr/bin/ffmpeg"), (o.Media.Input.SampleRate, o.Media.Limits.MaxConnections, o.Media.Limits.IdleTimeoutMs, o.Media.Ffmpeg.Program));
        Assert.Equal(Path.Combine(_folder, "site"), o.WebRoot);
        Assert.Equal(["FFMPEG_BIN", "HOST", "IDLE_TIMEOUT_MS", "MAX_CONNECTIONS", "PORT", "SAMPLE_RATE", "WEB_ROOT"], o.FromEnvironment.Order());
    }

    [Fact]
    public void Origins_lose_spaces_and_trailing_slashes() =>
        Assert.Equal(["https://a.example", "http://b.example:81"], Load(null, ("CORS_ORIGIN", " https://a.example/ ,, http://b.example:81//")).CorsOrigins);

    [Theory]
    [InlineData("PORT", "70000", "PORT must be a whole number from 0 to 65535 (got \"70000\")")]
    [InlineData("PORT", "http", "PORT must be a whole number from 0 to 65535 (got \"http\")")]
    [InlineData("SAMPLE_RATE", "100", "SAMPLE_RATE must be a whole number from 8000 to 192000 (got \"100\")")]
    [InlineData("MAX_CONNECTIONS", "0", "MAX_CONNECTIONS must be a whole number from 1 to 1000 (got \"0\")")]
    [InlineData("MAX_CONNECTIONS", "2.5", "MAX_CONNECTIONS must be a whole number from 1 to 1000 (got \"2.5\")")]
    [InlineData("IDLE_TIMEOUT_MS", "-1", "IDLE_TIMEOUT_MS must be a whole number from 1000 to 86400000 (got \"-1\")")]
    public void A_wrong_value_stops_the_start(string name, string value, string message) =>
        Assert.Equal(message, Assert.Throws<InvalidOperationException>(() => Load(null, (name, value))).Message);

    [Fact]
    public void The_FFT_size_is_not_read_from_the_environment()
    {
        var fft = Load(null, ("FFT_SIZE", "2048"), ("HOP_SIZE", "1024")).Media.Fft;
        Assert.Equal((512, 256), (fft.Size, fft.Hop));
    }

    [Fact]
    public void The_server_folder_is_where_the_settings_are()
    {
        Assert.Equal(_folder, ServerOptions.FindServerFolder(_folder));
        Assert.Equal(AppContext.BaseDirectory, ServerOptions.FindServerFolder(Path.GetTempPath()));
        Assert.True(File.Exists(Path.Combine(AppContext.BaseDirectory, MediaSettings.FileName)), "the build copies the settings beside the program");
    }

    [Fact]
    public void The_settings_as_text_do_not_show_the_key() =>
        Assert.DoesNotContain("secret-value", Load(null, ("ANTHROPIC_API_KEY", "secret-value")).ToString());

    [Fact]
    public void The_file_is_read_as_Node_reads_it() // expected values: util.parseEnv of Node 22 with the same text
    {
        var values = DotEnv.Parse("# comment\r\nA=1\n  B = two words  # note\nexport C=three\nD=\"quoted # not a comment\" # comment\nE='single \\n'\nF=\"line\\nbreak\"\nG=\"two\nlines\"\nH=`back \"quotes\"`\nI=\nJ=\"open\nK=a=b\nA=later\nnot a setting\nL = 'x'y\nM=#only comment\n=none\nN=last");
        Assert.Equal(new Dictionary<string, string>
        {
            ["A"] = "later", ["B"] = "two words", ["C"] = "three", ["D"] = "quoted # not a comment", ["E"] = "single \\n", ["F"] = "line\nbreak",
            ["G"] = "two\nlines", ["H"] = "back \"quotes\"", ["I"] = "", ["J"] = "\"open", ["K"] = "a=b", ["L"] = "x", ["M"] = "", ["N"] = "last",
        }, values);
        Assert.Empty(DotEnv.Read(Path.Combine(_folder, "missing.env")));
    }
}
