using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Server.Tests.Helpers;

/// <summary>An answer, reduced to what is compared.</summary>
internal sealed record Answer(int Status, SortedDictionary<string, string> Headers, string Body)
{
    public string ContentType => Headers.GetValueOrDefault("content-type", "");
}

/// <summary>What the Node server answered (specs/008-csharp-maui/data-model.md § 7), and how to compare with it.</summary>
internal static class Recording
{
    public static JsonNode Load(string file) => JsonNode.Parse(File.ReadAllText(Repository.File($"tests/Server.Tests/Recorded/{file}")))!;

    public static TheoryData<string> Names(string file) => [.. Load(file).AsArray().Select(entry => (string)entry!["name"]!)];

    public static JsonNode Entry(string file, string name) => Load(file).AsArray().Single(entry => (string)entry!["name"]! == name)!;

    public static Answer Expected(JsonNode entry)
    {
        var response = entry["response"]!;
        var headers = new SortedDictionary<string, string>(response["headers"]!.AsObject().ToDictionary(h => h.Key, h => (string)h.Value!));
        return new Answer((int)response["status"]!, headers, (string?)response["bodyBase64"] ?? (string)response["body"]!);
    }

    /// <summary>Sends the recorded request.</summary>
    public static async Task<Answer> Replay(TestServer server, JsonNode entry)
    {
        var request = entry["request"]!;
        var body = request["large"] is { } large
            ? (string)large["before"]! + new string(((string)large["repeat"]!)[0], (int)large["count"]!) + (string)large["after"]!
            : (string?)request["body"];
        var headers = request["headers"]!.AsObject().Select(h => (h.Key, (string)h.Value!)).ToArray();
        using var response = await server.Send((string)request["method"]!, (string)request["path"]!, body, null, headers);

        var kept = new SortedDictionary<string, string>();
        foreach (var (name, values) in response.Headers.Concat(response.Content.Headers))
        {
            var lower = name.ToLowerInvariant();
            if (lower is "content-type" or "cache-control" or "content-range" || lower.StartsWith("access-control-allow-"))
                kept[lower] = string.Join(", ", values);
        }
        var bytes = await response.Content.ReadAsByteArrayAsync();
        var binary = kept.GetValueOrDefault("content-type", "").StartsWith("image/png");
        return new Answer((int)response.StatusCode, kept, binary ? Convert.ToBase64String(bytes) : Encoding.UTF8.GetString(bytes));
    }

    /// <summary>Null when the answers mean the same, else what differs.</summary>
    public static string? Difference(Answer expected, Answer actual)
    {
        if (expected.Status != actual.Status) return $"status {actual.Status} instead of {expected.Status}: {actual.Body}";
        var headers = (string.Join('\n', expected.Headers), string.Join('\n', actual.Headers));
        if (headers.Item1 != headers.Item2) return $"headers\n{headers.Item2}\ninstead of\n{headers.Item1}";
        var (a, b) = (Normal(expected), Normal(actual));
        return a == b ? null : $"body\n{b}\ninstead of\n{a}";
    }

    private static string Normal(Answer answer)
    {
        var body = answer.Body.ReplaceLineEndings("\n");
        if (answer.ContentType.StartsWith("text/event-stream"))
            body = string.Join('\n', body.Split('\n').Where(line => line.StartsWith("data: ")).Select(line => line[6..]));
        else if (!answer.ContentType.StartsWith("application/json") || body == "") return body;
        return Normal(JsonNode.Parse(body))!.ToJsonString(new(Json.Options) { WriteIndented = true });
    }

    private static readonly HashSet<string> RecordedTools = ["add", "get_time", "summarize_text", "ask_claude"];

    /// <summary>A list of tools without those added after the recording: a new tool is one new file and must not fail these tests.</summary>
    private static JsonNode? WithoutNewTools(string field, JsonNode? value) => field == "tools" && value is JsonArray tools
        ? new JsonArray([.. tools.Where(tool => tool is not JsonObject o || o["name"] is not JsonValue name || RecordedTools.Contains((string)name!)).Select(tool => tool?.DeepClone())])
        : value;

    /// <summary>JSON with sorted fields. "$schema" and the note about background tasks, which nobody uses, are left out.</summary>
    public static JsonNode? Normal(JsonNode? node) => node switch
    {
        JsonObject o => new JsonObject(o.Where(p => p.Key is not ("$schema" or "execution")).OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => KeyValuePair.Create(p.Key, Normal(WithoutNewTools(p.Key, p.Value))))),
        JsonArray a => new JsonArray([.. a.Select(Normal)]),
        JsonValue v when v.GetValueKind() == JsonValueKind.String => Text((string)v!),
        _ => node?.DeepClone(),
    };

    /// <summary>The server's own facts: how long it runs, and on what.</summary>
    private static string Text(string text) => text.Contains("\"uptimeSeconds\"")
        ? System.Text.RegularExpressions.Regex.Replace(text, "\"uptimeSeconds\": [0-9]+", "\"uptimeSeconds\": 0")
        : text;

    /// <summary>
    /// The answer must be the recorded one, or exactly the accepted difference. A difference that is no longer needed fails too.
    /// </summary>
    public static void Compare(string name, Answer expected, Answer actual)
    {
        var difference = Difference(expected, actual);
        if (!AcceptedDifferences.All.TryGetValue(name, out var accepted))
        {
            Assert.True(difference is null, difference);
            return;
        }
        Assert.True(difference is not null, $"This is no longer different. Remove it from AcceptedDifferences ({accepted.Row}).");
        var problem = Difference(accepted.Apply(expected), actual);
        Assert.True(problem is null, $"Not the accepted difference ({accepted.Row}): {problem}");
    }
}
