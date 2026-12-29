using System.Text.Json.Nodes;
using BrainHarness.Server.Claude;

namespace BrainHarness.Server.Tests.Helpers;

/// <summary>Gives the recorded answers in order, and keeps everything that was sent to it.</summary>
internal sealed class FakeClaude(JsonArray? replies) : IClaudeClient
{
    private readonly Queue<JsonNode> _replies = new(replies?.Select(reply => reply!) ?? []);

    public List<JsonObject> Requests { get; } = [];
    public bool HasKey => replies is not null;

    public Task<ClaudeReply> SendAsync(JsonObject request, CancellationToken cancellation)
    {
        Requests.Add((JsonObject)request.DeepClone());
        var reply = _replies.Dequeue();
        return reply["error"] switch
        {
            JsonObject error => throw ClaudeError.FromApi((int)error["status"]!, error["body"]!.ToJsonString()),
            JsonValue kind when (string)kind! == "timeout" => throw ClaudeError.Timeout(),
            not null => throw ClaudeError.Connection(),
            null => Task.FromResult(new ClaudeReply((string?)reply["stop_reason"], (JsonArray)reply["content"]!.DeepClone(), reply["stop_details"]?.DeepClone() as JsonObject)),
        };
    }
}
