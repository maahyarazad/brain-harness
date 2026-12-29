using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using NodaTime;

namespace BrainHarness.Server.Mcp.Tools;

[McpServerToolType]
internal static class GetTimeTool
{
    [McpServerTool(Name = "get_time", Title = "Get current time")]
    [Description("Return the current date and time for an IANA timezone.")]
    public static CallToolResult Run(
        TimeProvider time,
        [Description("IANA timezone, e.g. 'Asia/Dubai' or 'America/New_York'")] string timezone = "UTC") =>
        JsTime.TryFormat(Instant.FromDateTimeOffset(time.GetUtcNow()), timezone, out var text)
            ? ToolResult.Text(text)
            : ToolResult.Error($"Invalid timezone: {timezone}");
}
