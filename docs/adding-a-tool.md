# Adding a tool to Brain Harness

This guide walks you through adding a new tool to the Brain Harness MCP server and seeing it in the playground. Every future integration (Slack, Telegram, …) follows the same steps, so this is the pattern to learn.

## 1. What a tool is

A **tool** is an action that an AI model (or any MCP client) can call. In Brain Harness each tool is one C# file in `server/Mcp/Tools/`: a class marked `[McpServerToolType]` with one method. The server finds it by itself when it starts.

| Part | What it is | Who uses it |
|---|---|---|
| `[McpServerTool(Name = …)]` | Unique name, e.g. `get_time` | Claude and MCP clients call the tool by this name |
| `[McpServerTool(Title = …)]` | Human-friendly label | The playground's "Tools & prompts" list |
| `[Description]` on the method | What the tool does and when to use it | **Claude reads this to decide whether to call the tool** |
| The method's parameters, each with a `[Description]` | The arguments | They become the JSON Schema that clients see; the server checks arguments against it before your method runs; the playground builds its form from it |
| The method's body | The work | Runs when the tool is called |

A method returns its text:

```csharp
return "the result";
```

If something can go wrong, use `CallToolResult` as the return type and return an error instead of throwing, so the model can see what happened and recover:

```csharp
return ToolResult.Error("Invalid timezone: Mars/Base"); // and ToolResult.Text("…") when it works
```

Look at `server/Mcp/Tools/AddTool.cs` (simplest) and `GetTimeTool.cs` (with error handling) for real examples.

## 2. Add the example `echo` tool

1. Copy the example file:

   ```bash
   cp server/Mcp/Tools/EchoTool.cs.example server/Mcp/Tools/EchoTool.cs
   ```

2. Start the server again: `dotnet run --project server`.

That's it. There's nothing to register, no route to add and nothing to change in the web client.

## 3. See it working

**In the playground** (http://localhost:5173):

- Open **Tools & prompts**: `echo` is listed. Select it, type a message, and click **Run echo**. The message comes back.
- In the chat box, type: `Use the echo tool to repeat "hello from Brain Harness"`. A 🔧 `echo` card appears with the input Claude chose and the result.

**Over MCP** (the way Claude Desktop, Cursor or any other MCP client sees it):

```bash
curl -s http://127.0.0.1:3000/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

`echo` appears in the `tools` list. Call it with:

```bash
curl -s http://127.0.0.1:3000/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"echo","arguments":{"message":"hi"}}}'
```

## 4. Write descriptions for Claude

Claude only knows what your tool does from its `[Description]` and those of its arguments. Good descriptions:

- Say what the tool does **and when it's useful** ("Use this to post a message to a Slack channel when the user asks to notify the team.")
- Name the format of each argument ("IANA timezone, e.g. 'Asia/Dubai'", "Slack channel ID like C0123456789").
- Mention limits or side effects ("Sends a real message: confirm with the user first").

If Claude isn't using your tool when you expect it to, improve the description before anything else.

## 5. Keep secrets on the server

Integrations need tokens (a Slack bot token, a Telegram bot token, …):

- Put them in `server/.env` (git-ignored), e.g. `SLACK_BOT_TOKEN=xoxb-...`, and add an empty line for each to `server/.env.example`, so others know which variables to set.
- Add a property to `server/ServerOptions.cs` and fill it in `Load`, like the others: `SlackBotToken = Text("SLACK_BOT_TOKEN")`. A tool gets the settings by asking for them: a parameter of type `ServerOptions` is filled in by the server and never shown to clients.
- For the deployed server, also add the variable to the "Write its .env" step of `.github/workflows/deploy-server.yml`, from a GitHub secret.
- Never accept tokens as tool arguments, and never include them in the text a tool returns. Tool results are shown in the playground and sent to Claude.

## 6. Next: integrations

A real integration has the same shape. The method just calls an external API. For example, a Slack tool would look roughly like this (not implemented yet; this is the shape to follow):

```csharp
[McpServerToolType]
internal static class SlackPostMessageTool
{
    private static readonly HttpClient Http = new();

    [McpServerTool(Name = "slack_post_message", Title = "Post to Slack")]
    [Description("Post a message to a Slack channel. Use when the user asks to send or share something in Slack.")]
    public static async Task<CallToolResult> Run(
        ServerOptions options,
        [Description("Slack channel ID, e.g. C0123456789")] string channel,
        [Description("Message text"), MinLength(1)] string text,
        CancellationToken cancellation)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://slack.com/api/chat.postMessage");
        request.Headers.Authorization = new("Bearer", options.SlackBotToken);
        request.Content = JsonContent.Create(new { channel, text });
        using var response = await Http.SendAsync(request, cancellation);
        var data = await response.Content.ReadFromJsonAsync<JsonElement>(cancellation);
        return data.GetProperty("ok").GetBoolean()
            ? ToolResult.Text($"Posted to {channel}.")
            : ToolResult.Error($"Slack error: {data.GetProperty("error")}");
    }
}
```

A Telegram `telegram_send_message` tool follows the same pattern with `https://api.telegram.org/bot<TOKEN>/sendMessage`. Receiving messages from Slack or Telegram (webhooks, bots replying in a chat) is a separate step: it needs a public URL and a new route, and it will be its own feature.
