using BrainHarness.Audio;

namespace BrainHarness.App;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
        var builder = MauiApp.CreateBuilder();
        builder.UseMauiApp<StudioApplication>();
        builder.Services.AddSingleton(_ => ReadSettings());
#if CHECKS
        builder.Services.AddHybridWebViewDeveloperTools();
#endif
        return builder.Build();
    }

    /// <summary>server/media.config.jsonc, which is packed into the app.</summary>
    private static MediaSettings ReadSettings()
    {
        using var file = FileSystem.OpenAppPackageFileAsync(MediaSettings.FileName).GetAwaiter().GetResult();
        using var reader = new StreamReader(file);
        return MediaSettings.Parse(reader.ReadToEnd());
    }
}
