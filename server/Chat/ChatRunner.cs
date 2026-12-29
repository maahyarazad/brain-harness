using System.Text.Json;
using System.Text.Json.Nodes;
using BrainHarness.Server.Claude;
using BrainHarness.Server.Mcp;
using ModelContextProtocol;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;

namespace BrainHarness.Server.Chat;

internal sealed record ToolCall(string? Id, string Name, JsonNode? Input, string Output, bool IsError);

internal sealed record ChatResult(string Reply, IReadOnlyList<ToolCall> ToolCalls, string? StopReason);

/// <summary>Answers a prompt. Claude can use every tool of the MCP server (server-http.md § Chat).</summary>
internal sealed class ChatRunner(ClaudeText claude, PlaygroundMcp mcp)
{
    private const int MaxToolCalls = 10;
    private const int MaxExchanges = 20;
    private const string SystemPrompt =
        "You are Brain Harness, a helpful assistant in a developer playground for an MCP server. " +
        "Use the available tools whenever they give a more accurate or up-to-date answer than your " +
        "own knowledge (for example the current time or arithmetic). Answer concisely in plain text.";

    /// <param name="history">
    /// The conversation so far, exactly as earlier answers gave it in newMessages. It is only ever added to: Claude's
    /// thinking blocks belong to the exact conversation they were made in.
    /// </param>
    public async Task<(ChatResult Result, JsonArray NewMessages)> Run(string prompt, JsonArray history, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(prompt)) throw ApiException.Invalid("Prompt must be a non-empty string.");
        if (history.Count(IsPrompt) >= MaxExchanges)
            throw new ApiException(400, "conversation_full", $"This conversation has reached {MaxExchanges} exchanges. Clear to start a new one.");
        claude.RequireKey();

        var messages = (JsonArray)history.DeepClone();
        messages.Add(ClaudeText.UserMessage(prompt.Trim()));
        var result = await RunTools(messages, cancellation);
        var added = result.StopReason == "refusal" ? [] : messages.Skip(history.Count).Select(m => m?.DeepClone()).ToArray();
        return (result, new JsonArray(added));
    }

    /// <summary>Asks Claude, runs the tools it wants, sends the results back, and so on until the final answer.</summary>
    /// <param name="messages">Grows with every step.</param>
    public Task<ChatResult> RunTools(JsonArray messages, CancellationToken cancellation) => mcp.Use(async client =>
    {
        var known = await client.ListToolsAsync(cancellationToken: cancellation);
        var tools = new JsonArray([.. known.Select(tool => ToolForClaude(tool.ProtocolTool))]);
        List<ToolCall> calls = [];
        while (true)
        {
            var reply = await claude.Send(claude.Request(messages, SystemPrompt, tools), cancellation);
            // A declined request stays out of the conversation
            if (reply.Refusal is { } refusal) return new ChatResult(refusal, calls, "refusal");
            messages.Add(AssistantMessage(reply)); // exactly as it came, with the thinking blocks
            if (reply.StopReason == "pause_turn") continue; // a long turn on Claude's side: send it back to go on
            if (reply.StopReason != "tool_use") return new ChatResult(reply.Text, calls, reply.StopReason);

            var results = new JsonArray();
            var limit = false;
            foreach (var use in reply.Content.OfType<JsonObject>().Where(block => (string?)block["type"] == "tool_use"))
            {
                if (calls.Count >= MaxToolCalls)
                {
                    limit = true;
                    results.Add(ResultBlock((string?)use["id"], $"Tool-call limit reached ({MaxToolCalls} per prompt).", true));
                    continue;
                }
                var call = await Call(client, known, use, cancellation);
                calls.Add(call);
                results.Add(ResultBlock(call.Id, call.Output, call.IsError));
            }
            messages.Add(ClaudeText.UserMessage(results)); // all results in one message
            if (!limit) continue;

            var last = await claude.Send(claude.Request(messages, SystemPrompt, tools, new JsonObject { ["type"] = "none" }), cancellation);
            messages.Add(AssistantMessage(last));
            return new ChatResult(last.Text, calls, "tool_limit");
        }
    }, cancellation);

    private static async Task<ToolCall> Call(McpClient client, IEnumerable<McpClientTool> known, JsonObject use, CancellationToken cancellation)
    {
        var name = (string?)use["name"] ?? "";
        var input = use["input"];
        ToolCall Done(string output, bool isError) => new((string?)use["id"], name, input?.DeepClone(), output, isError);

        if (!known.Any(tool => tool.Name == name)) return Done($"MCP error -32602: Tool {name} not found", true);
        try
        {
            var result = await client.CallToolAsync(new CallToolRequestParams { Name = name, Arguments = Arguments(input as JsonObject) }, cancellation);
            return Done(ToolResult.TextOf(result), result.IsError ?? false);
        }
        catch (McpException e)
        {
            return Done(e.Message, true); // Claude is told, so that it can recover
        }
    }

    public static Dictionary<string, JsonElement> Arguments(JsonObject? arguments) =>
        arguments?.ToDictionary(entry => entry.Key, entry => JsonSerializer.SerializeToElement(entry.Value)) ?? [];

    private static JsonObject ToolForClaude(Tool tool)
    {
        var schema = JsonObject.Create(tool.InputSchema)!;
        schema.Remove("$schema");
        return new JsonObject { ["name"] = tool.Name, ["description"] = tool.Description ?? "", ["input_schema"] = schema };
    }

    private static JsonObject AssistantMessage(ClaudeReply reply) => new() { ["role"] = "assistant", ["content"] = reply.Content.DeepClone() };

    private static JsonObject ResultBlock(string? id, string content, bool isError)
    {
        var block = new JsonObject { ["type"] = "tool_result", ["tool_use_id"] = id, ["content"] = content };
        if (isError) block["is_error"] = true;
        return block;
    }

    /// <summary>What the person wrote: a user message that is not only tool results.</summary>
    private static bool IsPrompt(JsonNode? message)
    {
        if (message is not JsonObject m || m["role"] is not JsonValue role || !role.TryGetValue<string>(out var who) || who != "user") return false;
        return m["content"] switch
        {
            JsonValue text => text.TryGetValue<string>(out _),
            JsonArray blocks => blocks.Any(b => b is not JsonObject block || block["type"]?.ToString() != "tool_result"),
            _ => false,
        };
    }
}
