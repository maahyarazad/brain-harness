namespace BrainHarness.App.WinUI;

/// <summary>Where the program starts on Windows.</summary>
public partial class App : MauiWinUIApplication
{
    public App() => InitializeComponent();

    protected override MauiApp CreateMauiApp() => MauiProgram.CreateMauiApp();
}
