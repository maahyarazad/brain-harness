using System.Text.Json;
using System.Text.Json.Nodes;

namespace BrainHarness.Server.Api;

/// <summary>Reads and checks the bodies of the API, in the order and with the texts of server-http.md § Errors.</summary>
internal static class RequestChecks
{
    public const int MaxBody = 1024 * 1024;
    private static readonly JsonDocumentOptions Strict = new() { AllowDuplicateProperties = false };

    public static async Task<JsonObject> ReadObject(HttpContext context)
    {
        using var body = new MemoryStream();
        await context.Request.Body.CopyToAsync(body, context.RequestAborted); // Kestrel stops above MaxBody
        var type = context.Request.ContentType?.Split(';')[0].Trim().ToLowerInvariant();
        if (type is null or "" && body.Length == 0 || type == "text/plain") throw NotAnObject();
        if (type != "application/json") throw ApiException.Invalid($"The content type must be application/json (got {(type is null or "" ? "none" : type)}).");
        if (body.Length == 0) throw ApiException.Invalid("The request body is empty. Send JSON.");
        try
        {
            return JsonNode.Parse(body.GetBuffer().AsSpan(0, (int)body.Length), null, Strict) as JsonObject ?? throw NotAnObject();
        }
        catch (JsonException)
        {
            throw ApiException.Invalid("The request body is not valid JSON.");
        }
    }

    public static (string Prompt, JsonArray History) Chat(JsonObject body)
    {
        if (!body.TryGetPropertyValue("prompt", out var promptNode)) throw ApiException.Invalid("body must have required property 'prompt'");
        if (promptNode is not JsonValue value || !value.TryGetValue<string>(out var prompt)) throw ApiException.Invalid("body/prompt must be string");
        if (!body.TryGetPropertyValue("history", out var historyNode)) return (prompt, []);
        if (historyNode is not JsonArray history) throw ApiException.Invalid("body/history must be array");
        for (var i = 0; i < history.Count; i++)
            if (history[i] is not JsonObject) throw ApiException.Invalid($"body/history/{i} must be object");
        return (prompt, history);
    }

    public static JsonObject Arguments(JsonObject body)
    {
        if (!body.TryGetPropertyValue("arguments", out var node)) return [];
        return node as JsonObject ?? throw ApiException.Invalid("body/arguments must be object");
    }

    private static ApiException NotAnObject() => ApiException.Invalid("body must be object");
}
