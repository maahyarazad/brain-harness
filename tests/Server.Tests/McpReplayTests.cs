using BrainHarness.Server.Tests.Helpers;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>Every recorded request to /mcp.</summary>
public class McpReplayTests
{
    public static TheoryData<string> Names => Recording.Names("mcp.json");

    [Theory, MemberData(nameof(Names))]
    public async Task The_answer_is_the_recorded_one(string name)
    {
        var entry = Recording.Entry("mcp.json", name);
        await using var server = await TestServer.Start();
        var expected = Recording.Expected(entry);
        // "Cache-Control of the answers on /mcp" in § Accepted differences
        if (expected.ContentType == "text/event-stream") expected.Headers["cache-control"] = "no-store, no-cache";
        Recording.Compare($"mcp: {name}", expected, await Recording.Replay(server, entry));
    }

    [Fact]
    public async Task One_new_file_is_enough_for_a_tool() // FR-008, with the example of docs/adding-a-tool.md
    {
        await using var server = await TestServer.Start(moreTools: typeof(McpReplayTests).Assembly);
        var (_, capabilities) = await server.Get("/api/capabilities");
        Assert.Contains("\"echo\"", capabilities);
        using var answer = await server.Send("POST", "/api/tools/echo", """{"arguments":{"message":"hello"}}""");
        Assert.Equal("""{"output":"hello","isError":false}""", await answer.Content.ReadAsStringAsync());
    }
}
