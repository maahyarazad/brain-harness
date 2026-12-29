using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Anthropic;
using Anthropic.Exceptions;
using Anthropic.Models.Beta.Messages;

namespace BrainHarness.Server.Claude;

/// <summary>What can go wrong when asking Claude (server-http.md § Errors of the API).</summary>
internal sealed class ClaudeError(int status, string code, string message, string toolText) : ApiException(status, code, message)
{
    public override string ToolText => toolText;

    public static ApiException MissingKey() => new(503, "missing_api_key", "ANTHROPIC_API_KEY is not set on the server.");

    public static ClaudeError Timeout() => new(504, "upstream_timeout", "Claude took too long to answer. Try again.", "Request timed out.");

    public static ClaudeError Connection() => new(502, "upstream_error", "Connection error.", "Connection error.");

    public static ClaudeError Unreadable() => new(502, "upstream_error", "Claude's answer could not be read.", "Claude's answer could not be read.");

    /// <param name="body">The API's answer: {"type":"error","error":{"type","message"}}.</param>
    public static ClaudeError FromApi(int status, string? body)
    {
        var json = Parse(body);
        var toolText = json is null ? $"{status} {(string.IsNullOrWhiteSpace(body) ? "status code (no body)" : body)}" : $"{status} {Json.Text(json)}";
        return status switch
        {
            429 => new(429, "rate_limited", "Anthropic rate limit reached. Wait a moment and try again.", toolText),
            401 => new(502, "upstream_error", "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in server/.env.", toolText),
            _ => new(502, "upstream_error", TextOf(json) ?? toolText, toolText),
        };
    }

    private static JsonNode? Parse(string? body)
    {
        try
        {
            return string.IsNullOrWhiteSpace(body) ? null : JsonNode.Parse(body);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string? TextOf(JsonNode? json) =>
        json is JsonObject o && o["error"] is JsonObject error && error["message"] is JsonValue v && v.TryGetValue<string>(out var text) ? text : null;
}

/// <summary>The official SDK, given and giving raw JSON, so that message blocks survive unchanged (research R8).</summary>
internal sealed class ClaudeClient : IClaudeClient
{
    public const string Beta = "server-side-fallback-2026-07-01";
    private static readonly Dictionary<string, JsonElement> Headers = new() { ["anthropic-beta"] = JsonSerializer.SerializeToElement(Beta) };
    private readonly AnthropicClient? _client;

    /// <param name="timeout">For one try. 50 seconds keeps the answer within the browser's 60.</param>
    public ClaudeClient(string? key, HttpMessageHandler? handler = null, TimeSpan? timeout = null)
    {
        if (string.IsNullOrEmpty(key)) return;
        _client = new AnthropicClient
        {
            ApiKey = key,
            HttpClient = new HttpClient(handler ?? new SocketsHttpHandler()) { Timeout = Timeout.InfiniteTimeSpan },
            MaxRetries = 1,
            Timeout = timeout ?? TimeSpan.FromSeconds(50),
        };
    }

    public bool HasKey => _client is not null;

    public async Task<ClaudeReply> SendAsync(JsonObject request, CancellationToken cancellation)
    {
        if (_client is null) throw ClaudeError.MissingKey();
        var body = request.ToDictionary(entry => entry.Key, entry => JsonSerializer.SerializeToElement(entry.Value));
        try
        {
            var message = await _client.Beta.Messages.Create(MessageCreateParams.FromRawUnchecked(Headers, new Dictionary<string, JsonElement>(), body), cancellation);
            return new ClaudeReply(
                message.StopReason?.Raw(),
                JsonArray.Create(message.RawData["content"]) ?? [],
                message.RawData.TryGetValue("stop_details", out var details) && details.ValueKind == JsonValueKind.Object ? JsonObject.Create(details) : null);
        }
        catch (AnthropicApiException e)
        {
            throw ClaudeError.FromApi((int)e.StatusCode, e.ResponseBody);
        }
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            throw ClaudeError.Timeout();
        }
        catch (Exception e) when (e is AnthropicIOException or HttpRequestException)
        {
            throw ClaudeError.Connection();
        }
        catch (Exception e) when (e is JsonException or AnthropicInvalidDataException or KeyNotFoundException)
        {
            throw ClaudeError.Unreadable();
        }
    }
}
