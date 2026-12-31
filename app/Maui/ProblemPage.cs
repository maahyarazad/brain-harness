namespace BrainHarness.App;

/// <summary>In place of the studio when the system lacks what it needs.</summary>
public sealed class ProblemPage : ContentPage
{
    public ProblemPage((string Text, Uri Address) problem)
    {
        var button = new Button { Text = "Open the download page", HorizontalOptions = LayoutOptions.Start };
        button.Clicked += async (_, _) =>
        {
            try
            {
                await Launcher.OpenAsync(problem.Address);
            }
            catch
            {
                button.Text = problem.Address.ToString(); // no browser: the person can read the address
            }
        };
        Content = new VerticalStackLayout
        {
            Padding = 32,
            Spacing = 20,
            MaximumWidthRequest = 640,
            VerticalOptions = LayoutOptions.Center,
            Children = { new Label { Text = problem.Text, FontSize = 18 }, button },
        };
    }
}
