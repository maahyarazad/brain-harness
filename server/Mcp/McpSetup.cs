using System.Text.Json.Nodes;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace BrainHarness.Server.Mcp;

/// <summary>The MCP server: every tool, prompt and resource of this program, found by its attributes.</summary>
internal static class McpSetup
{
    public const string Name = "brain-harness";
    public const string Version = "1.0.0";

    /// <summary>The order people know from the playground. New tools follow by name.</summary>
    private static readonly string[] Order = ["add", "get_time", "summarize_text", "ask_claude"];

    public static void AddMcp(this IServiceCollection services, System.Reflection.Assembly? moreTools = null)
    {
        var builder = services.AddMcpServer(options => options.ServerInfo = new Implementation { Name = Name, Version = Version })
            .WithHttpTransport(options => options.Stateless = true)
            .WithToolsFromAssembly(typeof(McpSetup).Assembly)
            .WithPromptsFromAssembly(typeof(McpSetup).Assembly)
            .WithResourcesFromAssembly(typeof(McpSetup).Assembly)
            .WithRequestFilters(filters => filters
                .AddCallToolFilter(next => async (context, cancellation) =>
                {
                    var schema = (context.MatchedPrimitive as McpServerTool)?.ProtocolTool.InputSchema;
                    return schema is { } known && ArgumentCheck.Problem(context.Params!.Name, known, context.Params.Arguments) is { } problem
                        ? ToolResult.Error(problem)
                        : await next(context, cancellation);
                })
                .AddGetPromptFilter(next => async (context, cancellation) =>
                {
                    var prompt = (context.MatchedPrimitive as McpServerPrompt)?.ProtocolPrompt;
                    return prompt is not null && ArgumentCheck.PromptProblem(prompt, context.Params!.Arguments) is { } problem
                        ? throw new McpProtocolException(problem, McpErrorCode.InvalidParams)
                        : await next(context, cancellation);
                })
                .AddListToolsFilter(next => async (context, cancellation) =>
                {
                    var result = await next(context, cancellation);
                    result.Tools = [.. result.Tools.OrderBy(tool => Array.IndexOf(Order, tool.Name) is var at and >= 0 ? at : Order.Length).ThenBy(tool => tool.Name, StringComparer.Ordinal)];
                    return result;
                }));
        if (moreTools is not null) builder.WithToolsFromAssembly(moreTools);
        services.AddSingleton<PlaygroundMcp>();
    }

    public static void MapMcpServer(this WebApplication app)
    {
        app.MapMcp("/mcp");
        // Without sessions there is nothing to listen to and nothing to end
        app.MapMethods("/mcp", ["GET", "DELETE"], context => Json.Write(context, 405, new JsonObject
        {
            ["jsonrpc"] = "2.0",
            ["error"] = new JsonObject { ["code"] = -32000, ["message"] = "Method not allowed." },
            ["id"] = null,
        }));
    }
}
