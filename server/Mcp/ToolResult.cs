using ModelContextProtocol.Protocol;

namespace BrainHarness.Server.Mcp;

/// <summary>What a tool answers. An error is an answer too, so that Claude knows about it and can try something else.</summary>
internal static class ToolResult
{
    public static CallToolResult Text(string text) => new() { Content = [new TextContentBlock { Text = text }] };

    public static CallToolResult Error(string text) => new() { Content = [new TextContentBlock { Text = text }], IsError = true };

    /// <summary>The text parts of an answer, joined.</summary>
    public static string TextOf(CallToolResult result) => string.Join('\n', result.Content.OfType<TextContentBlock>().Select(block => block.Text));
}
