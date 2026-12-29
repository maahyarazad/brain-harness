using System.Text.Json.Nodes;
using BrainHarness.Server.Claude;
using BrainHarness.Server.Tests.Helpers;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>Every recorded conversation: the answer, and everything that was sent to Claude.</summary>
public class ChatReplayTests
{
    public static TheoryData<string> Names => Recording.Names("chat.json");

    [Theory, MemberData(nameof(Names))]
    public async Task The_conversation_is_the_recorded_one(string name)
    {
        var entry = Recording.Entry("chat.json", name);
        var claude = new FakeClaude(entry["claudeReplies"] as JsonArray);
        await using var server = await TestServer.Start(claude: claude);
        var actual = await Recording.Replay(server, entry);

        var recorded = entry["claudeRequests"]!.AsArray();
        Assert.Equal(recorded.Count, claude.Requests.Count);
        foreach (var (expected, sent) in recorded.Zip(claude.Requests))
        {
            var request = (JsonObject)expected!.DeepClone();
            Assert.Equal(ClaudeClient.Beta, (string)request["betas"]!.AsArray().Single()!); // sent as a header: ClaudeClientTests
            request.Remove("betas");
            Assert.Equal(Text(request), Text(sent));
        }

        // The studio's own wording of an error of the API, instead of the whole JSON
        var answer = Recording.Expected(entry);
        if (actual.Status == 502 && JsonNode.Parse(answer.Body)!["error"]!["message"]!.GetValue<string>() is var text && text.IndexOf(" {", StringComparison.Ordinal) is var at and > 0)
        {
            var message = JsonNode.Parse(text[at..])!["error"]!["message"]!.DeepClone(); // "Other API errors in the chat"
            answer = answer with { Body = new JsonObject { ["error"] = new JsonObject { ["code"] = "upstream_error", ["message"] = message } }.ToJsonString() };
        }
        Recording.Compare(name, answer, actual);
    }

    private static string Text(JsonNode node) => Recording.Normal(node)!.ToJsonString(new(Json.Options) { WriteIndented = true });
}
