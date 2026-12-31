using System.Reflection;
using System.Runtime.InteropServices;

namespace BrainHarness.Audio;

/// <summary>The functions of FFTW (single precision) that are used, and where its library is found.</summary>
internal static unsafe class FftwNative
{
    private const string Library = "fftw3f";
    private const string Framework = "fftw3f.framework/fftw3f";

    /// <summary>FFTW_ESTIMATE: plan at once, without trying out algorithms first.</summary>
    public const uint Estimate = 64;

    /// <summary>FFTW's planner is not thread-safe: every call that makes or destroys a plan holds this.</summary>
    public static readonly Lock Planner = new();

    private static readonly Lazy<nint> Handle = new(() => Load(FilesFor(System, AppContext.BaseDirectory)));

    static FftwNative() => NativeLibrary.SetDllImportResolver(typeof(FftwNative).Assembly, (name, _, _) => name == Library ? Handle.Value : 0);

    [DllImport(Library)] public static extern void* fftwf_malloc(nuint bytes);
    [DllImport(Library)] public static extern void fftwf_free(void* memory);
    [DllImport(Library)] public static extern nint fftwf_plan_dft_r2c_1d(int n, float* input, float* output, uint flags);
    [DllImport(Library)] public static extern void fftwf_execute(nint plan);
    [DllImport(Library)] public static extern void fftwf_destroy_plan(nint plan);

    /// <summary>For example "fftw-3.3.10-sse2". Not a function but a text inside the library.</summary>
    public static string Version => Marshal.PtrToStringAnsi(NativeLibrary.GetExport(Handle.Value, "fftwf_version")) ?? "";

    // Mac Catalyst counts as iOS too, so it is asked first
    private static string System =>
        OperatingSystem.IsWindows() ? "windows" : OperatingSystem.IsMacCatalyst() ? "maccatalyst" : OperatingSystem.IsIOS() ? "ios" : OperatingSystem.IsMacOS() ? "macos" : "linux";

    /// <summary>
    /// Where the library is looked for: beside the program (Windows, and the tests on a Mac), Ubuntu's libfftw3-single3, the
    /// file inside the Android app, or the framework inside the iPhone or Mac app.
    /// </summary>
    /// <param name="folder">The program's own, with a slash at its end.</param>
    internal static string[] FilesFor(string system, string folder) => system switch
    {
        "windows" => ["fftw3f.dll"],
        "macos" => ["libfftw3f.dylib"],
        "ios" => [$"@rpath/{Framework}", $"{folder}Frameworks/{Framework}"],
        "maccatalyst" => [$"@rpath/{Framework}", $"{folder}../Frameworks/{Framework}"],
        _ => ["libfftw3f.so.3", "libfftw3f.so"],
    };

    internal static nint Load(string[] files)
    {
        List<string> problems = [];
        foreach (var file in files)
        {
            try
            {
                // A name with a folder goes to the system as it is; .NET would look for it beside the program
                return file.Contains('/') ? NativeLibrary.Load(file) : NativeLibrary.Load(file, Assembly.GetExecutingAssembly(), null);
            }
            catch (Exception e) when (e is DllNotFoundException or BadImageFormatException)
            {
                problems.Add(e.Message.ReplaceLineEndings(" ").Trim());
            }
        }
        throw new DllNotFoundException($"FFTW could not be loaded ({string.Join(", ", files)}): {problems[0]}");
    }
}
