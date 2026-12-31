using BrainHarness.Server.Tests.Helpers;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>Every recorded request to pages, files and the API.</summary>
public class HttpReplayTests
{
    public static TheoryData<string> Names => Recording.Names("http.json");

    [Theory, MemberData(nameof(Names))]
    public async Task The_answer_is_the_recorded_one(string name)
    {
        var entry = Recording.Entry("http.json", name);
        await using var server = await TestServer.Start((string?)entry["cors"] is { } origin ? TestServer.Options with { CorsOrigins = [origin] } : null);
        Recording.Compare(name, Recording.Expected(entry), await Recording.Replay(server, entry));
    }

    [Fact]
    public async Task No_answer_names_the_server()
    {
        await using var server = await TestServer.Start();
        using var response = await server.Send("GET", "/health");
        Assert.Empty(response.Headers.Server);
    }

    [Fact]
    public void Every_accepted_difference_belongs_to_a_recording()
    {
        var names = new[] { "http.json", "mcp.json", "chat.json" }.SelectMany(file => Recording.Load(file).AsArray().Select(e => (file == "mcp.json" ? "mcp: " : "") + (string)e!["name"]!)).ToHashSet();
        Assert.All(AcceptedDifferences.All.Keys, name => Assert.Contains(name, names));
    }
}
