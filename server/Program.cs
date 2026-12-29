using BrainHarness.Server;

// dotnet run --project server                 the website, the API, MCP and /fft on http://127.0.0.1:3000
// dotnet run --project server -- --check      the settings in effect, and what is missing
try
{
    var options = ServerOptions.Load(ServerOptions.FindServerFolder(Directory.GetCurrentDirectory()), Environment.GetEnvironmentVariable);
    if (args.Contains("--check")) return SelfCheck.Run(options, Console.Out);
    await ServerApp.Build(options, ServerParts.Real(options)).RunAsync();
    return 0;
}
catch (Exception e) when (e is InvalidOperationException or IOException)
{
    // A wrong setting, a missing settings file, or a port that is taken
    Console.Error.WriteLine($"The server cannot start: {e.Message}");
    return 1;
}
