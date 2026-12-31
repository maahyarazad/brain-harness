using System.IO.Pipelines;
using Microsoft.Extensions.Options;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace BrainHarness.Server.Mcp;

/// <summary>
/// The playground and the chat use the tools through real MCP calls, exactly like an outside client, only in memory.
/// </summary>
internal sealed class PlaygroundMcp(IServiceProvider services, IOptions<McpServerOptions> options)
{
    public async Task<T> Use<T>(Func<McpClient, Task<T>> work, CancellationToken cancellation)
    {
        Pipe toServer = new(), toClient = new();
        await using var server = McpServer.Create(
            new StreamServerTransport(toServer.Reader.AsStream(), toClient.Writer.AsStream(), "playground"), options.Value, null, services);
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        var running = server.RunAsync(stop.Token);
        try
        {
            await using var client = await McpClient.CreateAsync(
                new StreamClientTransport(toServer.Writer.AsStream(), toClient.Reader.AsStream()),
                new McpClientOptions { ClientInfo = new() { Name = "brain-harness-playground", Version = "1.0.0" } },
                cancellationToken: cancellation);
            return await work(client);
        }
        finally
        {
            await stop.CancelAsync();
            await running.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }
}
