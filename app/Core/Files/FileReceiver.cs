using BrainHarness.App.Bridge;

namespace BrainHarness.App.Files;

/// <summary>
/// Takes files from the page in pieces (contracts/app-bridge.md § Files). Each file has its own queue, so the messages
/// return at once, stay in order, and files do not wait for each other. Every file gets exactly one "done".
/// </summary>
public sealed class FileReceiver(IFileSaver saver, Action<AppMessage> send)
{
    private readonly Lock _gate = new();
    private readonly Dictionary<long, Incoming> _files = [];

    public void Start(FileStart message)
    {
        lock (_gate)
        {
            var file = new Incoming(message);
            if (!_files.TryAdd(message.Id, file)) return;
            Queue(file, async () =>
            {
                if (message.Size < 0) throw new FileSaveException(FileProblem.WriteFailed);
                file.Target = await saver.CreateAsync(FileNames.Safe(message.Name), message.Type, message.Size, file.Cancel.Token);
                file.Cancel.Token.ThrowIfCancellationRequested();
                Answer(file, new FileNext(message.Id, 0));
            });
        }
    }

    public void Piece(FilePiece message) => Queue(message.Id, async file =>
    {
        await WriteAsync(file, message);
        Answer(file, new FileNext(message.Id, file.NextIndex));
    });

    /// <summary>The quick way on Android: the answer comes back at once instead of a "file.next".</summary>
    /// <returns>Empty when the piece is written, otherwise a <see cref="FileProblem"/>. Then the file has ended.</returns>
    public async Task<string> PieceAsync(FilePiece message)
    {
        Incoming? file;
        Task work;
        var written = false;
        lock (_gate)
        {
            if (!_files.TryGetValue(message.Id, out file)) return FileProblem.Cancelled;
            Queue(file, async () =>
            {
                await WriteAsync(file, message);
                written = true;
            });
            work = file.Work;
        }
        await work;
        return written ? "" : file.Problem ?? FileProblem.WriteFailed;
    }

    private static async Task WriteAsync(Incoming file, FilePiece message)
    {
        var bytes = Convert.FromBase64String(message.Data);
        if (message.Index != file.NextIndex || bytes.Length > file.Start.Size - file.Received) throw new FileSaveException(FileProblem.WriteFailed);
        await file.Target!.WriteAsync(bytes);
        file.Received += bytes.Length;
        file.NextIndex++;
    }

    public void End(FileEnd message) => Queue(message.Id, async file =>
    {
        if (file.Received != file.Start.Size) throw new FileSaveException(FileProblem.WriteFailed);
        var where = await file.Target!.FinishAsync();
        await CloseAsync(file, new Done(message.Id, true, Where: where));
    });

    public void Cancel(FileCancel message)
    {
        Incoming? file;
        lock (_gate) file = _files.GetValueOrDefault(message.Id);
        file?.Cancel.Cancel();
        Queue(message.Id, _ => throw new FileSaveException(FileProblem.Cancelled));
    }

    /// <summary>Removes every unfinished file, without an answer: the page that sent them is gone.</summary>
    public async Task ResetAsync()
    {
        List<Incoming> files;
        lock (_gate)
        {
            files = [.. _files.Values];
            _files.Clear(); // the next page counts its ids from 1 again
            foreach (var file in files)
            {
                file.Silent = true;
                Queue(file, () => throw new FileSaveException(FileProblem.Cancelled));
            }
        }
        foreach (var file in files) file.Cancel.Cancel();
        await Task.WhenAll(files.Select(file => file.Work));
    }

    private void Queue(long id, Func<Incoming, Task> work)
    {
        lock (_gate)
        {
            if (_files.TryGetValue(id, out var file)) Queue(file, () => work(file));
        }
    }

    private void Queue(Incoming file, Func<Task> work)
    {
        var before = file.Work;
        file.Work = Task.Run(async () =>
        {
            await before;
            if (file.Closed) return;
            try
            {
                await work();
            }
            catch (Exception e)
            {
                await CloseAsync(file, Done.Failed(file.Start.Id, FileProblem.CodeOf(e)));
            }
        });
    }

    private async Task CloseAsync(Incoming file, Done done)
    {
        file.Closed = true;
        file.Problem = done.Error;
        try
        {
            if (file.Target is not null) await file.Target.DisposeAsync();
        }
        catch
        {
            // It could not be removed. There is nothing more to do about it
        }
        lock (_gate)
        {
            if (_files.GetValueOrDefault(file.Start.Id) == file) _files.Remove(file.Start.Id);
        }
        Answer(file, done);
    }

    private void Answer(Incoming file, AppMessage message)
    {
        lock (_gate)
        {
            if (!file.Silent) send(message);
        }
    }

    private sealed class Incoming(FileStart start)
    {
        public FileStart Start { get; } = start;
        public CancellationTokenSource Cancel { get; } = new();
        public Task Work { get; set; } = Task.CompletedTask;
        public IUnfinishedFile? Target { get; set; }
        public int NextIndex { get; set; }
        public long Received { get; set; }
        public bool Closed { get; set; }
        /// <summary>Why it ended, or null.</summary>
        public string? Problem { get; set; }
        public bool Silent { get; set; }
    }
}
