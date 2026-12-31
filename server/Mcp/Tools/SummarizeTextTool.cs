using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using BrainHarness.Server.Claude;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace BrainHarness.Server.Mcp.Tools;

[McpServerToolType]
internal static class SummarizeTextTool
{
    [McpServerTool(Name = "summarize_text", Title = "Summarize text")]
    [Description("Summarize a piece of text using Claude. Useful for long documents or articles.")]
    public static async Task<CallToolResult> Run(
        ClaudeText claude,
        CancellationToken cancellation,
        [Description("The text to summarize"), MinLength(1)] string text,
        [Description("Output format of the summary"), AllowedValues("bullets", "paragraph", "one-line")] string style = "bullets")
    {
        try
        {
            return ToolResult.Text(await claude.Ask(
                $"Summarize the following text as {style}:\n\n{text}",
                "You are a precise summarizer. Return only the summary, with no preamble.",
                cancellation));
        }
        catch (ApiException e)
        {
            return ToolResult.Error($"Summarization failed: {e.ToolText}");
        }
    }
}
