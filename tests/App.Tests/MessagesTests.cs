using System.Text.Json;
using System.Text.Json.Nodes;
using BrainHarness.App.Bridge;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.App.Tests;

/// <summary>Every example of app/bridge-examples.json, which the JavaScript tests read too.</summary>
public class MessagesTests
{
    private static readonly JsonNode Examples = JsonNode.Parse(File.ReadAllText(Repository.File("app/bridge-examples.json")))!;
    private static readonly SpectrumConfig Config = new(22050, 4, 2, 3);

    [Fact]
    public void Every_message_of_the_page_is_read()
    {
        PageMessage[] expected =
        [
            new Ready(), new MicStart(1), new MicPause(1), new MicResume(1), new MicStop(1),
            new FileStart(1, "julia-20261229-181500.png", "image/png", 5), new FilePiece(1, 0, "aGVsbG8="), new FileEnd(1), new FileCancel(1),
            new Copy(2, "https://visualization-playground.space/studio/julia?c=1.q1YqU7IyrAUA"), new Pick(3), new SetScreen(true), new Awake(true),
            new BackDone(1, true),
        ];
        Assert.Equal(expected, Examples["fromPage"]!.AsArray().Select(m => BridgeJson.Read(m!.ToJsonString())));
        Assert.Equal(typeof(PageMessage).Assembly.GetTypes().Count(t => t.BaseType == typeof(PageMessage)), expected.Length);
    }

    [Fact]
    public void Every_message_of_the_app_is_written()
    {
        AppMessage[] messages =
        [
            new Hello("windows", "1.0.0"), new Hello("android", "1.0.0"), new Hello("mac", "1.0.0"), new Hello("ios", "1.0.0"),
            new MicState(1, "on", Config), new MicState(1, "paused", Why: "hidden"),
            new MicState(1, "failed", Code: "mic-denied"), new MicSpectra(1, 0, 2, 2, 1798564640123.5, "AAAAAAAAgD8AAABAAABAQAAAgEAAALDA"),
            new FileNext(1, 0), new Done(1, true, Where: @"Pictures\Visualization Playground"), new Done(2, true),
            new Done(3, true, Name: "my-visualizations.vizstudio.json", Text: "{\"format\":\"vizstudio\",\"formatVersion\":1,\"items\":[]}"),
            Done.Failed(1, "no-space"), new ScreenIs(true), new Back(1),
        ];
        var examples = Examples["fromApp"]!.AsArray();
        Assert.Equal(examples.Count, messages.Length);
        foreach (var (example, message) in examples.Zip(messages))
        {
            var written = BridgeJson.Write(message);
            Assert.True(JsonNode.DeepEquals(example, JsonNode.Parse(written)), $"{written} is not {example!.ToJsonString()}");
        }
        Assert.Equal(typeof(AppMessage).Assembly.GetTypes().Count(t => t.BaseType == typeof(AppMessage)), messages.Select(m => m.GetType()).Distinct().Count());
    }

    [Theory]
    [InlineData("")]
    [InlineData("{")]
    [InlineData("null")]
    [InlineData("[]")]
    [InlineData("5")]
    [InlineData("{}")]
    [InlineData("""{"t":5}""")]
    [InlineData("""{"t":"something-new","id":1}""")]
    [InlineData("""{"t":"mic.start"}""")]
    [InlineData("""{"t":"mic.start","session":"1"}""")]
    [InlineData("""{"t":"copy","id":1,"text":null}""")]
    public void Unknown_and_broken_messages_are_nothing(string text) => Assert.Null(BridgeJson.Read(text));

    [Fact]
    public void Unknown_fields_are_ignored_and_t_may_come_last() =>
        Assert.Equal(new MicStart(7), BridgeJson.Read("""{"later":{"a":[1]},"session":7,"t":"mic.start"}"""));

    [Fact]
    public void Any_text_survives()
    {
        const string text = "ü 😀 \" \\ \n </script> %20+";
        using var json = JsonDocument.Parse(BridgeJson.Write(new Done(1, true, Text: text)));
        Assert.Equal(text, json.RootElement.GetProperty("text").GetString());
    }
}
