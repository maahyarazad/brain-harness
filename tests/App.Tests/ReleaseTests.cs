using System.Text;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.App.Tests;

/// <summary>
/// The check mode (app/Maui/CheckMode.cs) replaces the microphone and the person's folders. It must not be in a program
/// that people get. The builds are looked at when they are there; app/Maui is not built with these tests.
/// </summary>
public class ReleaseTests
{
    private static readonly string[] Names = ["BH_TONE", "BH_FILES", "CheckMode"];

    private static List<string> Programs(string configuration)
    {
        var folder = Repository.File($"app/Maui/bin/{configuration}");
        if (!Directory.Exists(folder)) Assert.Skip($"app/Maui has no {configuration} build");
        var programs = Directory.EnumerateFiles(folder, "VisualizationPlayground.dll", SearchOption.AllDirectories).ToList();
        if (programs.Count == 0) Assert.Skip($"app/Maui has no {configuration} build");
        return programs;
    }

    /// <summary>Texts of the code are UTF-16 in a .NET program, names of classes UTF-8.</summary>
    private static bool Contains(string program, string name)
    {
        var bytes = File.ReadAllBytes(program).AsSpan();
        return bytes.IndexOf(Encoding.Unicode.GetBytes(name)) >= 0 || bytes.IndexOf(Encoding.UTF8.GetBytes(name)) >= 0;
    }

    [Fact]
    public void A_Release_build_has_no_check_mode() =>
        Assert.All(Programs("Release"), program => Assert.All(Names, name => Assert.False(Contains(program, name), $"{program} contains {name}")));

    [Fact]
    public void A_Debug_build_has_it_so_the_search_works() =>
        Assert.All(Programs("Debug"), program => Assert.All(Names, name => Assert.True(Contains(program, name), $"{program} does not contain {name}")));
}
