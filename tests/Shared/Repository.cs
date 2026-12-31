namespace BrainHarness.Tests;

/// <summary>Finds files of the repository: upwards from the working folder, then from the program's folder.</summary>
internal static class Repository
{
    public static string Root { get; } = Find(Directory.GetCurrentDirectory()) ?? Find(AppContext.BaseDirectory)
        ?? throw new DirectoryNotFoundException("The tests must run inside the repository (BrainHarness.slnx was not found).");

    public static string File(string path) => Path.Combine(Root, path.Replace('/', Path.DirectorySeparatorChar));

    /// <summary>A recording of float32 values, little-endian.</summary>
    public static float[] Floats(string path)
    {
        var bytes = System.IO.File.ReadAllBytes(File(path));
        var values = new float[bytes.Length / 4];
        Buffer.BlockCopy(bytes, 0, values, 0, values.Length * 4);
        return values;
    }

    private static string? Find(string start)
    {
        for (var folder = new DirectoryInfo(start); folder is not null; folder = folder.Parent)
            if (System.IO.File.Exists(Path.Combine(folder.FullName, "BrainHarness.slnx"))) return folder.FullName;
        return null;
    }
}
