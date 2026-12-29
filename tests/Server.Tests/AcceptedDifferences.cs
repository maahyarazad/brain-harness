using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using BrainHarness.Server.Tests.Helpers;

namespace BrainHarness.Server.Tests;

/// <param name="Row">The row in server-http.md § Accepted differences.</param>
internal sealed record Accepted(string Row, int? Status = null, string? Body = null, string? ContentType = null, bool NoHeaders = false, Action<JsonNode>? Edit = null)
{
    public Answer Apply(Answer recorded)
    {
        var headers = new SortedDictionary<string, string>(NoHeaders ? [] : recorded.Headers);
        if (ContentType is not null) headers["content-type"] = ContentType;
        return new Answer(Status ?? recorded.Status, headers, Edit is null ? Body ?? recorded.Body : Edited(recorded.Body, Edit));
    }

    /// <summary>The recorded message of an event stream, changed.</summary>
    private static string Edited(string stream, Action<JsonNode> edit)
    {
        var message = JsonNode.Parse(stream.Split('\n').Single(line => line.StartsWith("data: "))[6..])!;
        edit(message);
        return $"data: {message.ToJsonString()}\n";
    }
}

/// <summary>Every recorded answer that the C# server gives differently, and exactly how.</summary>
internal static class AcceptedDifferences
{
    private static Accepted Invalid(string row, string message) => new(row, 400, $$$"""{"error":{"code":"invalid_request","message":"{{{message}}}"}}""");

    private const string Bodies = "Broken JSON, an empty JSON body, a body above 1 MiB, an unknown content type on /api";
    private const string Kinds = "prompt is a number; history is a text";

    public static readonly Dictionary<string, Accepted> All = new()
    {
        ["chat: broken JSON"] = Invalid(Bodies, "The request body is not valid JSON."),
        ["chat: empty JSON body"] = Invalid(Bodies, "The request body is empty. Send JSON."),
        ["chat: over 1 MiB"] = Invalid(Bodies, "The request body is larger than 1 MiB."),
        ["chat: XML"] = Invalid(Bodies, "The content type must be application/json (got application/xml)."),
        ["chat: a number as prompt"] = Invalid(Kinds, "body/prompt must be string"),
        ["chat: a text as history"] = Invalid(Kinds, "body/history must be array"),
        ["a text as history"] = Invalid(Kinds, "body/history must be array"),
        ["health: trailing slash"] = new("/health/", 200, """{"status":"ok"}""", "application/json; charset=utf-8", NoHeaders: true),
        ["site: /studio//x"] = new("An address with //", 404, """{"message":"Route GET:/studio//x not found","error":"Not Found","statusCode":404}"""),

        ["mcp: initialize"] = new("The capabilities list in MCP's initialize", Edit: message =>
            message["result"]!["capabilities"] = JsonNode.Parse("""{"logging":{},"prompts":{},"resources":{},"tools":{}}""")),
        ["mcp: tools/list"] = new("Titles in the lists of MCP", Edit: message =>
        {
            foreach (var tool in message["result"]!["tools"]!.AsArray()) tool!["annotations"] = new JsonObject { ["title"] = tool["title"]!.DeepClone() };
        }),
        ["mcp: resources/read info://server"] = new("runtime in server info", Edit: message =>
        {
            var content = message["result"]!["contents"]![0]!;
            content["text"] = System.Text.RegularExpressions.Regex.Replace((string)content["text"]!, "v22[0-9.]+", RuntimeInformation.FrameworkDescription);
        }),
        ["mcp: an unknown tool"] = new("An unknown tool called directly on /mcp",
            Body: """data: {"jsonrpc":"2.0","id":1,"error":{"code":-32602,"message":"Unknown tool: 'nope'"}}"""),
        ["mcp: summarize with its text"] = new("Titles in the lists of MCP", Edit: message =>
            message["result"]!["description"] = "Ask the model to summarize a piece of text"),
        ["mcp: an unknown method"] = new("Wording of MCP's own errors", Edit: message => message["error"]!["message"] = "Method 'nope/nope' is not available."),
        ["mcp: broken JSON"] = new("Broken JSON on /mcp", 400,
            """{"error":{"code":-32600,"message":"Bad Request: The POST body did not contain a valid JSON-RPC message: Expected start of a property name or value, but instead reached end of data. Path: $ | LineNumber: 0 | BytePositionInLine: 16."},"id":null,"jsonrpc":"2.0"}"""),
        ["mcp: a wrong Accept"] = new("Wording of MCP's own errors", ContentType: "application/json; charset=utf-8"),
    };
}
