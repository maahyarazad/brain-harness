using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace BrainHarness.Server.Mcp.Prompts;

/// <summary>A text template that an MCP client can fill in. Found by its attributes, like the tools.</summary>
[McpServerPromptType]
internal static class SummarizePrompt
{
    [McpServerPrompt(Name = "summarize", Title = "Summarize text")]
    [Description("Ask the model to summarize a piece of text")]
    public static PromptMessage Run([Description("Text to summarize")] string text) => new()
    {
        Role = Role.User,
        Content = new TextContentBlock { Text = $"Please summarize the following text in 3 bullet points:\n\n{text}" },
    };
}
