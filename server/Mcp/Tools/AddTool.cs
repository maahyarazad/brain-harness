using System.ComponentModel;
using ModelContextProtocol.Server;

namespace BrainHarness.Server.Mcp.Tools;

// Every tool is one file like this one. The attributes are all it takes: the server finds the class by itself, and the
// tool shows up on /mcp, in the playground and in the chat. docs/adding-a-tool.md explains it step by step.

[McpServerToolType]
internal static class AddTool
{
    [McpServerTool(Name = "add", Title = "Add numbers")]
    [Description("Add two numbers together and return the sum.")]
    public static string Run(
        [Description("First number")] double a,
        [Description("Second number")] double b) => JsNumber.ToText(a + b);
}
