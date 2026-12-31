using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using ModelContextProtocol.Server;

namespace BrainHarness.Server.Mcp.Resources;

/// <summary>Data that an MCP client can read.</summary>
[McpServerResourceType]
internal static class ServerInfoResource
{
    [McpServerResource(UriTemplate = "info://server", Name = "server-info", Title = "Server info", MimeType = "application/json")]
    [Description("Basic information about this MCP server")]
    public static string Read()
    {
        var uptime = DateTime.Now - System.Diagnostics.Process.GetCurrentProcess().StartTime;
        var info = new JsonObject
        {
            ["name"] = McpSetup.Name,
            ["runtime"] = RuntimeInformation.FrameworkDescription,
            ["uptimeSeconds"] = (long)Math.Round(uptime.TotalSeconds),
        };
        return info.ToJsonString(new(Json.Options) { WriteIndented = true, NewLine = "\n" });
    }
}
