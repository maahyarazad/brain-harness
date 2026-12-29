using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using BrainHarness.Server.Claude;
using BrainHarness.Server.Tests.Helpers;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>The real SDK with a stand-in for the network. The key is made up.</summary>
public class ClaudeClientTests
{
    private const string Key = "test-key-not-real";

    private sealed class Network(Func<int, HttpResponseMessage> answer, TimeSpan delay = default) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Request, string Body)> Sent { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellation)
        {
            Sent.Add((request, await request.Content!.ReadAsStringAsync(cancellation)));
            await Task.Delay(delay, cancellation);
            return answer(Sent.Count);
        }
    }

    private static HttpResponseMessage Answer(int status, string body) =>
        new((HttpStatusCode)status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static HttpResponseMessage Error(int status, string type, string message) =>
        Answer(status, $$$"""{"type":"error","error":{"type":"{{{type}}}","message":"{{{message}}}"}}""");

    private const string Blocks = """[{"type":"thinking","thinking":"Let me see…","signature":"c2ln+/="},{"type":"a_new_block","nested":{"list":[1,2.5,null,true],"text":"<ü> & \"q\" 🎵"}},{"type":"text","text":"Done.","citations":null}]""";
    private static readonly string Message =
        $$$"""{"id":"msg_1","type":"message","role":"assistant","model":"claude-sonnet-5-5","content":{{{Blocks}}},"stop_reason":"refusal","stop_sequence":null,"stop_details":{"type":"refusal","category":"cyber"},"usage":{"input_tokens":1,"output_tokens":1}}""";

    private static JsonObject Request() =>
        new ClaudeText(new ClaudeClient(null), TestServer.Options).Request([ClaudeText.UserMessage(JsonNode.Parse(Blocks)!)], "Be brief.", [new JsonObject { ["name"] = "x" }], new JsonObject { ["type"] = "none" });

    [Fact]
    public async Task The_request_goes_out_whole_with_the_beta_header()
    {
        var network = new Network(_ => Answer(200, Message));
        await new ClaudeClient(Key, network).SendAsync(Request(), default);

        var (request, body) = Assert.Single(network.Sent);
        Assert.Equal("/v1/messages", request.RequestUri!.AbsolutePath);
        Assert.Equal(["server-side-fallback-2026-07-01"], request.Headers.GetValues("anthropic-beta"));
        Assert.Equal([$"Bearer {Key}"], request.Headers.GetValues("Authorization")); // as the Node SDK sends it
        Assert.Equal(["2026-10-21"], request.Headers.GetValues("anthropic-version"));
        Assert.True(JsonNode.DeepEquals(Request(), JsonNode.Parse(body)), body);
        Assert.Equal("default", (string)JsonNode.Parse(body)!["fallbacks"]!);
    }

    [Fact]
    public async Task The_answer_comes_back_unchanged()
    {
        var reply = await new ClaudeClient(Key, new Network(_ => Answer(200, Message))).SendAsync(Request(), default);
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(Blocks), reply.Content), reply.Content.ToJsonString());
        Assert.Equal("refusal", reply.StopReason);
        Assert.Equal("Claude declined this request (cyber).", reply.Refusal);
        Assert.Equal("Done.", reply.Text);
    }

    [Fact]
    public async Task A_busy_API_is_asked_once_more()
    {
        var network = new Network(n => n == 1 ? Error(529, "overloaded_error", "Overloaded") : Answer(200, Message));
        await new ClaudeClient(Key, network).SendAsync(Request(), default);
        Assert.Equal(2, network.Sent.Count);
    }

    [Theory]
    [InlineData(400, "invalid_request_error", 502, "upstream_error", "It went wrong", 1)]
    [InlineData(401, "authentication_error", 502, "upstream_error", "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in server/.env.", 1)]
    [InlineData(429, "rate_limit_error", 429, "rate_limited", "Anthropic rate limit reached. Wait a moment and try again.", 2)]
    [InlineData(529, "overloaded_error", 502, "upstream_error", "It went wrong", 2)]
    public async Task Errors_of_the_API(int status, string type, int expectedStatus, string code, string message, int tries)
    {
        var network = new Network(_ => Error(status, type, "It went wrong"));
        var error = await Assert.ThrowsAnyAsync<ApiException>(() => new ClaudeClient(Key, network).SendAsync(Request(), default));
        Assert.Equal((expectedStatus, code, message), (error.Status, error.Code, error.Message));
        Assert.Equal($$$"""{{{status}}} {"type":"error","error":{"type":"{{{type}}}","message":"It went wrong"}}""", error.ToolText);
        Assert.Equal(tries, network.Sent.Count);
    }

    [Fact]
    public async Task No_answer_in_time_is_tried_twice()
    {
        var network = new Network(_ => Answer(200, Message), TimeSpan.FromSeconds(30));
        var error = await Assert.ThrowsAnyAsync<ApiException>(() => new ClaudeClient(Key, network, TimeSpan.FromMilliseconds(200)).SendAsync(Request(), default));
        Assert.Equal((504, "upstream_timeout", "Claude took too long to answer. Try again."), (error.Status, error.Code, error.Message));
        Assert.Equal(2, network.Sent.Count);
    }

    [Fact]
    public async Task A_lost_connection()
    {
        var network = new Network(_ => throw new HttpRequestException("connection reset"));
        var error = await Assert.ThrowsAnyAsync<ApiException>(() => new ClaudeClient(Key, network).SendAsync(Request(), default));
        Assert.Equal((502, "upstream_error", "Connection error."), (error.Status, error.Code, error.Message));
    }

    [Fact]
    public async Task An_answer_that_is_not_JSON_is_an_error_and_not_a_crash()
    {
        var error = await Assert.ThrowsAnyAsync<ApiException>(() => new ClaudeClient(Key, new Network(_ => Answer(200, "<html>"))).SendAsync(Request(), default));
        Assert.Equal((502, "upstream_error"), (error.Status, error.Code));
    }

    [Fact]
    public async Task A_visitor_who_leaves_is_not_a_timeout()
    {
        using var leaving = new CancellationTokenSource(100);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            new ClaudeClient(Key, new Network(_ => Answer(200, Message), TimeSpan.FromSeconds(30))).SendAsync(Request(), leaving.Token));
    }

    [Fact]
    public async Task Without_a_key_nothing_is_sent()
    {
        var client = new ClaudeClient("");
        Assert.False(client.HasKey);
        var error = await Assert.ThrowsAnyAsync<ApiException>(() => client.SendAsync(Request(), default));
        Assert.Equal((503, "missing_api_key"), (error.Status, error.Code));
    }
}
