using BrainHarness.App.Bridge;
using BrainHarness.App.Listening;
using Xunit;
using Answer = BrainHarness.App.Bridge.PageAddresses.Answer;

namespace BrainHarness.App.Tests;

/// <summary>The app's decisions that do not need Windows or Android.</summary>
public class SystemRulesTests
{
    [Theory]
    [InlineData("https://0.0.0.1/", Answer.Page)]
    [InlineData("https://0.0.0.1/studio", Answer.Page)]
    [InlineData("https://0.0.0.1/studio/julia?c=1.q1YqU7IyrAUA", Answer.Page)]
    [InlineData("https://0.0.0.1/playground/", Answer.Page)]
    [InlineData("https://0.0.0.1/assets/main-D7CqLSaq.js", Answer.Usual)]
    [InlineData("https://0.0.0.1/thumbs/julia.webp", Answer.Usual)]
    [InlineData("https://0.0.0.1/_framework/hybridwebview.js", Answer.Usual)]
    [InlineData("https://0.0.0.1/__hwvInvokeDotNet", Answer.Usual)]
    [InlineData("blob:https://0.0.0.1/8c1e5d0e", Answer.Usual)]
    [InlineData("data:image/png;base64,AAAA", Answer.Usual)]
    [InlineData("http://0.0.0.1/", Answer.Refuse)]
    [InlineData("https://0.0.0.1:8443/", Answer.Refuse)]
    [InlineData("https://0.0.0.1.example.com/", Answer.Refuse)]
    [InlineData("https://0.0.0.1@example.com/", Answer.Refuse)]
    [InlineData("https://name@0.0.0.1/", Answer.Refuse)]
    [InlineData("https://visualization-playground.space/studio", Answer.Refuse)]
    [InlineData("https://www.googletagmanager.com/gtag/js", Answer.Refuse)]
    [InlineData("file:///C:/Windows/win.ini", Answer.Refuse)]
    [InlineData("ms-settings:privacy", Answer.Refuse)]
    public void Only_the_apps_own_files_are_loaded(string address, Answer answer) => Assert.Equal(answer, PageAddresses.For(new Uri(address)));

    [Fact]
    public void An_address_without_a_place_is_refused() => Assert.Equal(Answer.Refuse, PageAddresses.For(new Uri("studio", UriKind.Relative)));

    [Theory]
    [InlineData(0x80070005, "mic-denied")]
    [InlineData(0x80070490, "mic-missing")]
    [InlineData(0x8889000A, "busy")]
    [InlineData(0x88890004, "lost")] // unplugged
    [InlineData(0x80004005, "lost")]
    public void Windows_errors_become_codes(uint error, string code) =>
        Assert.Equal(code, MicrophoneProblem.OfWindows(new System.Runtime.InteropServices.COMException("", unchecked((int)error))));

    [Fact]
    public void A_refusal_is_a_refusal_as_any_exception() => Assert.Equal("mic-denied", MicrophoneProblem.OfWindows(new UnauthorizedAccessException()));
}
