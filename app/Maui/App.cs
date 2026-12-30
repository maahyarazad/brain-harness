using BrainHarness.Audio;

namespace BrainHarness.App;

public sealed class StudioApplication(MediaSettings settings) : Application
{
    protected override Window CreateWindow(IActivationState? activationState)
    {
        var problem = StudioPage.Problem();
        var window = new Window
        {
            Title = "Visualization Playground",
            // Windows only; an Android app has the whole screen
            Width = 1280,
            Height = 860,
            MinimumWidth = 380,
            MinimumHeight = 480,
        };
        if (problem is null)
        {
            var studio = new StudioPage(settings);
            studio.Follow(window);
            window.Page = studio;
        }
        else
        {
            window.Page = new ProblemPage(problem.Value);
        }
        return window;
    }
}
