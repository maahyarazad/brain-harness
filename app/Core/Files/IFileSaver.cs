namespace BrainHarness.App.Files;

/// <summary>Where the page's files go (data-model.md § 6).</summary>
public interface IFileSaver
{
    /// <summary>Begins a file, under a temporary name or marked as unfinished. May ask the person for permission.</summary>
    /// <param name="name">Already made safe by <see cref="FileNames"/>.</param>
    /// <param name="type">For example "image/png".</param>
    /// <exception cref="FileSaveException"/>
    Task<IUnfinishedFile> CreateAsync(string name, string type, long size, CancellationToken cancel);
}

/// <summary>Disposing it before <see cref="FinishAsync"/> has succeeded removes it.</summary>
public interface IUnfinishedFile : IAsyncDisposable
{
    Task WriteAsync(ReadOnlyMemory<byte> bytes);

    /// <summary>Gives the file its name.</summary>
    /// <returns>The place to show, for example "Pictures\Visualization Playground".</returns>
    Task<string> FinishAsync();
}

/// <summary>The codes of contracts/app-bridge.md § Files.</summary>
public static class FileProblem
{
    public const string NoSpace = "no-space";
    /// <summary>The app may not write there.</summary>
    public const string Denied = "denied";
    public const string WriteFailed = "write-failed";
    public const string Cancelled = "cancelled";

    public static string CodeOf(Exception e) => e switch
    {
        FileSaveException known => known.Code,
        OperationCanceledException => Cancelled,
        UnauthorizedAccessException => Denied,
        // ERROR_DISK_FULL and ERROR_HANDLE_DISK_FULL on Windows, ENOSPC on Android
        IOException { HResult: unchecked((int)0x80070070) or unchecked((int)0x80070027) or 28 } => NoSpace,
        _ => WriteFailed,
    };
}

/// <param name="code">One of <see cref="FileProblem"/>.</param>
public sealed class FileSaveException(string code) : Exception($"The file was not saved: {code}")
{
    public string Code { get; } = code;
}
