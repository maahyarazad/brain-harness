using System.Runtime.InteropServices;
using BrainHarness.App.Files;

namespace BrainHarness.App;

/// <summary>The person's own folders, also when they moved them (data-model.md § 6).</summary>
internal static partial class WindowsFolders
{
    private const string Ours = "Visualization Playground";
    private static readonly Guid Downloads = new("374DE290-123F-4565-9164-39C4925E467B");

    public static SaveFolder For(string type)
    {
        var (path, name) = type.Split('/')[0] switch
        {
            "image" => (Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "Pictures"),
            "video" => (Environment.GetFolderPath(Environment.SpecialFolder.MyVideos), "Videos"),
            _ => (DownloadsPath(), "Downloads"),
        };
        if (path.Length == 0) throw new FileSaveException(FileProblem.WriteFailed);
        return new SaveFolder(Path.Combine(path, Ours), Path.Combine(name, Ours));
    }

    private static string DownloadsPath()
    {
        Marshal.ThrowExceptionForHR(SHGetKnownFolderPath(Downloads, 0, 0, out var text));
        try
        {
            return Marshal.PtrToStringUni(text) ?? "";
        }
        finally
        {
            Marshal.FreeCoTaskMem(text);
        }
    }

    [DllImport("shell32.dll", ExactSpelling = true)]
    private static extern int SHGetKnownFolderPath(in Guid id, uint flags, nint token, out nint path);
}
