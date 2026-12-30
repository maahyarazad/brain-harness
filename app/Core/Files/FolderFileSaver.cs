namespace BrainHarness.App.Files;

/// <param name="Path">The folder. It is made when it is missing.</param>
/// <param name="Shown">What the person reads, for example "Pictures\Visualization Playground".</param>
public sealed record SaveFolder(string Path, string Shown);

/// <summary>Saves into ordinary folders: on Windows, and on Android before version 10.</summary>
/// <param name="folderFor">From a type such as "image/png".</param>
/// <param name="freeSpace">Bytes free where a path is. For tests.</param>
/// <param name="saved">Gets the path of each finished file.</param>
public sealed class FolderFileSaver(Func<string, SaveFolder> folderFor, Func<string, long>? freeSpace = null, Action<string>? saved = null) : IFileSaver
{
    private readonly Func<string, long> _freeSpace = freeSpace ?? FreeSpace;

    public Task<IUnfinishedFile> CreateAsync(string name, string type, long size, CancellationToken cancel)
    {
        cancel.ThrowIfCancellationRequested();
        var folder = folderFor(type);
        Directory.CreateDirectory(folder.Path);
        if (_freeSpace(folder.Path) < size) throw new FileSaveException(FileProblem.NoSpace);
        return Task.FromResult<IUnfinishedFile>(new UnfinishedFile(folder, name, saved));
    }

    private static long FreeSpace(string path)
    {
        try
        {
            return new DriveInfo(Path.GetFullPath(path)).AvailableFreeSpace;
        }
        catch (Exception e) when (e is ArgumentException or IOException or UnauthorizedAccessException)
        {
            return long.MaxValue; // a network folder, for example. Writing will tell
        }
    }

    private sealed class UnfinishedFile : IUnfinishedFile
    {
        private readonly SaveFolder _folder;
        private readonly string _name;
        private readonly Action<string>? _saved;
        private readonly string _temporary;
        private readonly FileStream _stream;
        private bool _finished;

        public UnfinishedFile(SaveFolder folder, string name, Action<string>? saved)
        {
            _folder = folder;
            _name = name;
            _saved = saved;
            _temporary = Path.Combine(folder.Path, $"{name}.{Guid.NewGuid().ToString("N")[..8]}.part");
            _stream = new FileStream(_temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.Asynchronous);
        }

        public Task WriteAsync(ReadOnlyMemory<byte> bytes) => _stream.WriteAsync(bytes).AsTask();

        public async Task<string> FinishAsync()
        {
            await _stream.DisposeAsync();
            for (var number = 1; ; number++)
            {
                var path = Path.Combine(_folder.Path, FileNames.Numbered(_name, number));
                if (Path.Exists(path)) continue;
                try
                {
                    File.Move(_temporary, path, overwrite: false);
                    _finished = true;
                    _saved?.Invoke(path);
                    return _folder.Shown;
                }
                catch (IOException) when (Path.Exists(path))
                {
                    // Another program made it at this moment
                }
            }
        }

        public async ValueTask DisposeAsync()
        {
            if (_finished) return;
            try
            {
                await _stream.DisposeAsync();
            }
            catch (IOException)
            {
                // The last bytes did not fit. The file goes anyway
            }
            File.Delete(_temporary);
        }
    }
}
