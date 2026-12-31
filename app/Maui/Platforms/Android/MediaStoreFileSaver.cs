using System.Runtime.Versioning;
using Android.Content;
using Android.OS;
using Android.Provider;
using BrainHarness.App.Files;
using AndroidApplication = Android.App.Application;
using AndroidEnvironment = Android.OS.Environment;
using AndroidUri = Android.Net.Uri;
using MediaScannerConnection = Android.Media.MediaScannerConnection;

namespace BrainHarness.App;

/// <summary>The phone's shared folders (data-model.md § 6): pictures and videos appear in the gallery.</summary>
internal static class AndroidFolders
{
    private const string Ours = "Visualization Playground";

    /// <summary>For example "Pictures/Visualization Playground", which is also what the person reads.</summary>
    public static string For(string type) => $"{Shared(type)}/{Ours}";

    public static string Shared(string type) => type.Split('/')[0] switch
    {
        "image" => AndroidEnvironment.DirectoryPictures!,
        "video" => AndroidEnvironment.DirectoryMovies!,
        _ => AndroidEnvironment.DirectoryDownloads!,
    };
}

/// <summary>Android 10 and later: no permission is needed. A file is hidden from other apps until it is complete.</summary>
[SupportedOSPlatform("android29.0")]
internal sealed class MediaStoreFileSaver : IFileSaver
{
    private static ContentResolver Resolver => AndroidApplication.Context.ContentResolver!;

    public Task<IUnfinishedFile> CreateAsync(string name, string type, long size, CancellationToken cancel) => Task.Run<IUnfinishedFile>(() =>
    {
        cancel.ThrowIfCancellationRequested();
        // The app's own folder on the shared storage is on the same volume as the shared folders
        if (AndroidApplication.Context.GetExternalFilesDir(null) is { } folder)
        {
            using var space = new StatFs(folder.AbsolutePath);
            if (space.AvailableBytes < size) throw new FileSaveException(FileProblem.NoSpace);
        }
        var collection = CollectionFor(type);
        var place = AndroidFolders.For(type);
        using var values = new ContentValues();
        values.Put(MediaStore.IMediaColumns.DisplayName, FreeName(collection, place, name));
        values.Put(MediaStore.IMediaColumns.MimeType, type);
        values.Put(MediaStore.IMediaColumns.RelativePath, place);
        values.Put(MediaStore.IMediaColumns.IsPending, 1);
        var file = Resolver.Insert(collection, values) ?? throw new FileSaveException(FileProblem.WriteFailed);
        try
        {
            return new PendingFile(file, place, Resolver.OpenOutputStream(file, "w") ?? throw new FileSaveException(FileProblem.WriteFailed));
        }
        catch
        {
            Resolver.Delete(file, null, null);
            throw;
        }
    }, cancel);

    private static AndroidUri CollectionFor(string type) => type.Split('/')[0] switch
    {
        "image" => MediaStore.Images.Media.GetContentUri(MediaStore.VolumeExternalPrimary)!,
        "video" => MediaStore.Video.Media.GetContentUri(MediaStore.VolumeExternalPrimary)!,
        _ => MediaStore.Downloads.GetContentUri(MediaStore.VolumeExternalPrimary)!,
    };

    /// <summary>The same numbering as on Windows. Android itself takes care of files that this app cannot see.</summary>
    private static string FreeName(AndroidUri collection, string place, string name)
    {
        for (var number = 1; ; number++)
        {
            var candidate = FileNames.Numbered(name, number);
            using var found = Resolver.Query(
                collection,
                [IBaseColumns.Id],
                $"{MediaStore.IMediaColumns.DisplayName} = ? AND {MediaStore.IMediaColumns.RelativePath} = ?",
                [candidate, place + "/"],
                null);
            if (found is null || found.Count == 0) return candidate;
        }
    }

    private sealed class PendingFile(AndroidUri file, string place, Stream stream) : IUnfinishedFile
    {
        private bool _finished;

        public Task WriteAsync(ReadOnlyMemory<byte> bytes) => Task.Run(() => Try(() => stream.Write(bytes.Span)));

        public Task<string> FinishAsync() => Task.Run(() =>
        {
            Try(() =>
            {
                stream.Flush();
                stream.Dispose();
            });
            using var values = new ContentValues();
            values.Put(MediaStore.IMediaColumns.IsPending, 0);
            if (Resolver.Update(file, values, null, null) != 1) throw new FileSaveException(FileProblem.WriteFailed);
            _finished = true;
            return place;
        });

        public async ValueTask DisposeAsync()
        {
            if (_finished) return;
            await Task.Run(() =>
            {
                try
                {
                    stream.Dispose();
                }
                catch (Exception)
                {
                    // The last bytes did not fit. The file goes anyway
                }
                Resolver.Delete(file, null, null);
            });
        }

        /// <summary>Java's errors carry the reason only in their text.</summary>
        private static void Try(Action work)
        {
            try
            {
                work();
            }
            catch (Exception e) when (e.ToString().Contains("ENOSPC", StringComparison.Ordinal))
            {
                throw new FileSaveException(FileProblem.NoSpace);
            }
        }
    }
}

/// <summary>Android 7 to 9: ordinary folders, after asking for the storage permission.</summary>
internal sealed class PublicFolderSaver : IFileSaver
{
    private readonly FolderFileSaver _folders = new(FolderFor, saved: ShowInGallery);

    public async Task<IUnfinishedFile> CreateAsync(string name, string type, long size, CancellationToken cancel)
    {
        var permission = await MainThread.InvokeOnMainThreadAsync(Permissions.RequestAsync<Permissions.StorageWrite>);
        if (permission != PermissionStatus.Granted) throw new FileSaveException(FileProblem.Denied);
        return await _folders.CreateAsync(name, type, size, cancel);
    }

    private static SaveFolder FolderFor(string type)
    {
#pragma warning disable CA1422 // From Android 10 on there is MediaStoreFileSaver
        var root = AndroidEnvironment.GetExternalStoragePublicDirectory(AndroidFolders.Shared(type))!.ParentFile!.AbsolutePath;
#pragma warning restore CA1422
        var place = AndroidFolders.For(type);
        return new SaveFolder(Path.Combine(root, place), place);
    }

    private static void ShowInGallery(string path) => MediaScannerConnection.ScanFile(AndroidApplication.Context, [path], null, null);
}
