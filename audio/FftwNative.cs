using System.Reflection;
using System.Runtime.InteropServices;

namespace BrainHarness.Audio;

/// <summary>The functions of FFTW (single precision) that are used, and where its library is found.</summary>
internal static unsafe class FftwNative
{
    private const string Library = "fftw3f";

    /// <summary>FFTW_ESTIMATE: plan at once, without trying out algorithms first.</summary>
    public const uint Estimate = 64;

    /// <summary>FFTW's planner is not thread-safe: every call that makes or destroys a plan holds this.</summary>
    public static readonly Lock Planner = new();

    /// <summary>fftw3f.dll beside the program, Ubuntu's libfftw3-single3, or the file inside the Android app.</summary>
    private static readonly string[] Files = OperatingSystem.IsWindows() ? ["fftw3f.dll"] : ["libfftw3f.so.3", "libfftw3f.so"];

    private static readonly Lazy<nint> Handle = new(Load);

    static FftwNative() => NativeLibrary.SetDllImportResolver(typeof(FftwNative).Assembly, (name, _, _) => name == Library ? Handle.Value : 0);

    [DllImport(Library)] public static extern void* fftwf_malloc(nuint bytes);
    [DllImport(Library)] public static extern void fftwf_free(void* memory);
    [DllImport(Library)] public static extern nint fftwf_plan_dft_r2c_1d(int n, float* input, float* output, uint flags);
    [DllImport(Library)] public static extern void fftwf_execute(nint plan);
    [DllImport(Library)] public static extern void fftwf_destroy_plan(nint plan);

    /// <summary>For example "fftw-3.3.10-sse2". Not a function but a text inside the library.</summary>
    public static string Version => Marshal.PtrToStringAnsi(NativeLibrary.GetExport(Handle.Value, "fftwf_version")) ?? "";

    private static nint Load()
    {
        List<string> problems = [];
        foreach (var file in Files)
        {
            try
            {
                return NativeLibrary.Load(file, Assembly.GetExecutingAssembly(), null);
            }
            catch (Exception e) when (e is DllNotFoundException or BadImageFormatException)
            {
                problems.Add(e.Message.ReplaceLineEndings(" ").Trim());
            }
        }
        throw new DllNotFoundException($"FFTW could not be loaded ({string.Join(", ", Files)}): {problems[0]}");
    }
}
