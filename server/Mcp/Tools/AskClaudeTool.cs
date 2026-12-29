using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using BrainHarness.Server.Claude;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace BrainHarness.Server.Mcp.Tools;

[McpServerToolType]
internal static class AskClaudeTool
{
    [McpServerTool(Name = "ask_claude", Title = "Ask Claude")]
    [Description("Send a free-form question or task to Claude and return its answer.")]
    public static async Task<CallToolResult> Run(
        ClaudeText claude,
        CancellationToken cancellation,
        [Description("The question or task for Claude"), MinLength(1)] string question)
    {
        try
        {
            return ToolResult.Text(await claude.Ask(question, null, cancellation));
        }
        catch (ApiException e)
        {
            return ToolResult.Error($"Request failed: {e.ToolText}");
        }
    }
}
