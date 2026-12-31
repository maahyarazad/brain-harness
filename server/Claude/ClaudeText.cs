using System.Text.Json.Nodes;

namespace BrainHarness.Server.Claude;

/// <summary>The request every call shares, and the small helper behind the tools that ask Claude.</summary>
internal sealed class ClaudeText(IClaudeClient claude, ServerOptions options)
{
    /// <summary>
    /// max_tokens covers thinking and the answer, so it is generous. "medium" suits work with several tools.
    /// "fallbacks" lets the API try again when a safety check declines a request.
    /// </summary>
    public JsonObject Request(JsonArray messages, string? system = null, JsonArray? tools = null, JsonObject? toolChoice = null)
    {
        var request = new JsonObject
        {
            ["model"] = options.Model,
            ["max_tokens"] = 16000,
            ["output_config"] = new JsonObject { ["effort"] = "medium" },
            ["fallbacks"] = "default",
        };
        if (system is not null) request["system"] = system;
        if (tools is not null) request["tools"] = tools.DeepClone();
        request["messages"] = messages.DeepClone();
        if (toolChoice is not null) request["tool_choice"] = toolChoice;
        return request;
    }

    public void RequireKey()
    {
        if (!claude.HasKey) throw ClaudeError.MissingKey();
    }

    public Task<ClaudeReply> Send(JsonObject request, CancellationToken cancellation)
    {
        RequireKey();
        return claude.SendAsync(request, cancellation);
    }

    /// <summary>One question, one answer.</summary>
    public async Task<string> Ask(string prompt, string? system, CancellationToken cancellation)
    {
        var reply = await Send(Request([UserMessage(prompt)], system), cancellation);
        return reply.Refusal is { } refusal ? throw new ApiException(422, "refusal", refusal) : reply.Text;
    }

    public static JsonObject UserMessage(JsonNode content) => new() { ["role"] = "user", ["content"] = content };
}
