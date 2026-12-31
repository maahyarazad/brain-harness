using System.Text.Json.Nodes;

namespace BrainHarness.Server.Claude;

/// <param name="Content">Claude's message blocks, exactly as they came, also those nobody here knows.</param>
internal sealed record ClaudeReply(string? StopReason, JsonArray Content, JsonObject? StopDetails)
{
    /// <summary>The text blocks, joined (thinking and tool blocks are skipped).</summary>
    public string Text => string.Join('\n', Content
        .Where(block => (string?)block?["type"] == "text")
        .Select(block => (string?)block!["text"]));

    /// <summary>What to say when Claude declined, or null when it did not.</summary>
    public string? Refusal => StopReason == "refusal" ? $"Claude declined this request ({(string?)StopDetails?["category"] ?? "unspecified"})." : null;
}

/// <summary>Sends one request to Claude. Tests put a scripted stand-in here.</summary>
internal interface IClaudeClient
{
    /// <summary>False when no key is set: then every request fails with 503.</summary>
    bool HasKey { get; }

    /// <param name="request">The whole request body, as made by <see cref="ClaudeText.Request"/>.</param>
    /// <exception cref="ApiException">Anything that went wrong, ready to be shown.</exception>
    Task<ClaudeReply> SendAsync(JsonObject request, CancellationToken cancellation);
}
