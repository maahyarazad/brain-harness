using System.Text.Json.Nodes;
using BrainHarness.Server.Chat;
using BrainHarness.Server.Claude;
using BrainHarness.Server.Mcp;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;

namespace BrainHarness.Server.Api;

/// <summary>The playground's API (server-http.md § Addresses).</summary>
internal static class ApiEndpoints
{
    public static void MapApi(this WebApplication app)
    {
        app.MapPost("/api/chat", async (HttpContext context, ChatRunner chat) =>
        {
            var (prompt, history) = RequestChecks.Chat(await RequestChecks.ReadObject(context));
            var (result, newMessages) = await chat.Run(prompt, history, context.RequestAborted);
            var body = Describe(result);
            body["newMessages"] = newMessages;
            await Json.Write(context, 200, body);
        });
        app.MapGet("/api/capabilities", async (HttpContext context, PlaygroundMcp mcp) =>
            await Json.Write(context, 200, await Capabilities(mcp, context.RequestAborted)));
        app.MapPost("/api/tools/{name}", async (HttpContext context, PlaygroundMcp mcp, string name) =>
        {
            var arguments = RequestChecks.Arguments(await RequestChecks.ReadObject(context));
            await Json.Write(context, 200, await RunTool(mcp, name, arguments, context.RequestAborted));
        });
        app.MapPost("/api/prompts/{name}", async (HttpContext context, PlaygroundMcp mcp, ClaudeText claude, ChatRunner chat, string name) =>
        {
            var arguments = RequestChecks.Arguments(await RequestChecks.ReadObject(context));
            await Json.Write(context, 200, await RunPrompt(mcp, claude, chat, name, arguments, context.RequestAborted));
        });
    }

    private static JsonObject Describe(ChatResult result) => new()
    {
        ["reply"] = result.Reply,
        ["toolCalls"] = new JsonArray([.. result.ToolCalls.Select(call => new JsonObject
        {
            ["id"] = call.Id,
            ["name"] = call.Name,
            ["input"] = call.Input,
            ["output"] = call.Output,
            ["isError"] = call.IsError,
        })]),
        ["stopReason"] = result.StopReason,
    };

    private static Task<JsonObject> Capabilities(PlaygroundMcp mcp, CancellationToken cancellation) => mcp.Use(async client =>
    {
        var tools = await client.ListToolsAsync(cancellationToken: cancellation);
        var prompts = await client.ListPromptsAsync(cancellationToken: cancellation);
        return new JsonObject
        {
            ["server"] = new JsonObject { ["name"] = client.ServerInfo?.Name, ["version"] = client.ServerInfo?.Version },
            ["tools"] = new JsonArray([.. tools.Select(tool => tool.ProtocolTool).Select(tool => new JsonObject
            {
                ["kind"] = "tool",
                ["name"] = tool.Name,
                ["title"] = tool.Title ?? tool.Name,
                ["description"] = tool.Description ?? "",
                ["inputSchema"] = JsonObject.Create(tool.InputSchema),
            })]),
            ["prompts"] = new JsonArray([.. prompts.Select(prompt => prompt.ProtocolPrompt).Select(prompt => new JsonObject
            {
                ["kind"] = "prompt",
                ["name"] = prompt.Name,
                ["title"] = prompt.Title ?? prompt.Name,
                ["description"] = prompt.Description ?? "",
                // The arguments of a prompt are always texts; the playground's form wants them as a JSON Schema
                ["inputSchema"] = new JsonObject
                {
                    ["type"] = "object",
                    ["properties"] = new JsonObject((prompt.Arguments ?? []).Select(argument => KeyValuePair.Create<string, JsonNode?>(
                        argument.Name, new JsonObject { ["type"] = "string", ["description"] = argument.Description ?? "" }))),
                    ["required"] = new JsonArray([.. (prompt.Arguments ?? []).Where(argument => argument.Required == true).Select(argument => (JsonNode)argument.Name)]),
                },
            })]),
        };
    }, cancellation);

    private static Task<JsonObject> RunTool(PlaygroundMcp mcp, string name, JsonObject arguments, CancellationToken cancellation) => mcp.Use(async client =>
    {
        var tools = await client.ListToolsAsync(cancellationToken: cancellation);
        if (!tools.Any(tool => tool.Name == name)) throw new ApiException(404, "unknown_capability", $"No tool named \"{name}\".");
        try
        {
            var result = await client.CallToolAsync(new CallToolRequestParams { Name = name, Arguments = ChatRunner.Arguments(arguments) }, cancellation);
            return new JsonObject { ["output"] = ToolResult.TextOf(result), ["isError"] = result.IsError ?? false };
        }
        catch (McpException e)
        {
            return new JsonObject { ["output"] = e.Message, ["isError"] = true };
        }
    }, cancellation);

    /// <summary>Fills in the template, then sends it to Claude.</summary>
    private static async Task<JsonObject> RunPrompt(PlaygroundMcp mcp, ClaudeText claude, ChatRunner chat, string name, JsonObject arguments, CancellationToken cancellation)
    {
        var texts = await mcp.Use(async client =>
        {
            var prompts = await client.ListPromptsAsync(cancellationToken: cancellation);
            if (prompts.FirstOrDefault(p => p.Name == name)?.ProtocolPrompt is not { } prompt)
                throw new ApiException(404, "unknown_capability", $"No prompt template named \"{name}\".");
            claude.RequireKey();
            var given = ChatRunner.Arguments(arguments);
            if (ArgumentCheck.PromptProblem(prompt, given) is { } problem) throw ApiException.Invalid(problem);
            try
            {
                var filled = await client.GetPromptAsync(new GetPromptRequestParams { Name = name, Arguments = given }, cancellation);
                return filled.Messages.Select(message => (
                    Role: message.Role == Role.User ? "user" : "assistant",
                    Text: message.Content is TextContentBlock text ? text.Text : System.Text.Json.JsonSerializer.Serialize(message.Content, McpJsonUtilities.DefaultOptions))).ToList();
            }
            catch (McpException e)
            {
                throw ApiException.Invalid(e.Message);
            }
        }, cancellation);

        var messages = new JsonArray([.. texts.Select(m => new JsonObject { ["role"] = m.Role, ["content"] = m.Text })]);
        var body = new JsonObject { ["renderedPrompt"] = string.Join("\n\n", texts.Select(m => m.Text)) };
        foreach (var (key, value) in Describe(await chat.RunTools(messages, cancellation)).ToList()) body[key] = value?.DeepClone();
        return body;
    }
}
