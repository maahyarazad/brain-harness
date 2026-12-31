# Contract: pages, API and MCP on the C# server

**Implements**: FR-001, FR-002, FR-006, FR-008 · **Decisions**: research R1, R2, R8 to R11 · **Code**: `server/`

The answers below were taken from the Node server on 2026-12-29. The full texts are in the recording ([data-model.md § 7](../data-model.md)). Until the switch, the Node files named here are the source to port.

## Addresses

| Address | Answer |
|---|---|
| `GET`, `HEAD` `/health` | 200 `{"status":"ok"}` |
| `POST /api/chat` | `{ reply, toolCalls, stopReason, newMessages }` |
| `GET /api/capabilities` | `{ server, tools, prompts }` |
| `POST /api/tools/:name` | `{ output, isError }` |
| `POST /api/prompts/:name` | `{ renderedPrompt, reply, toolCalls, stopReason }` |
| `POST /mcp` | MCP over HTTP, without sessions |
| `GET`, `DELETE` `/mcp` | 405 `{"jsonrpc":"2.0","error":{"code":-32000,"message":"Method not allowed."},"id":null}` |
| `/fft` | [server-fft.md](./server-fft.md) |
| A page path, `GET` or `HEAD` | The website's page (below) |
| A file, `GET` or `HEAD` | From `server/public/`, then from `WEB_ROOT` |
| Anything else | 404 `{"message":"Route GET:/x not found","error":"Not Found","statusCode":404}` with the method and the path, without the query |

Order when the server starts: settings, WebSockets, CORS (only when `CORS_ORIGIN` is set), health, MCP, API, `/fft`, files and pages, 404. No `Server` header.

## Errors of the API

Every error is `{"error":{"code","message"}}`. Status 500 and above are logged.

| Status and code | When | Message |
|---|---|---|
| 400 `invalid_request` | The body is not a JSON object | `body must be object` |
| | No prompt | `body must have required property 'prompt'` |
| | An entry of `history` is not an object | `body/history/0 must be object` |
| | `arguments` is not an object | `body/arguments must be object` |
| | Empty prompt | `Prompt must be a non-empty string.` |
| 400 `conversation_full` | 20 exchanges | `This conversation has reached 20 exchanges. Clear to start a new one.` |
| 404 `unknown_capability` | | `No tool named "x".` · `No prompt template named "x".` |
| 422 `refusal` | Claude declined (Claude tools) | `Claude declined this request (category).` |
| 429 `rate_limited` | | `Anthropic rate limit reached. Wait a moment and try again.` |
| 500 `internal_error` | Anything unexpected | `Something went wrong on the server.` |
| 502 `upstream_error` | The key is wrong | `Anthropic rejected the API key. Check ANTHROPIC_API_KEY in server/.env.` |
| | Other errors of the API | Claude's own error text |
| 503 `missing_api_key` | | `ANTHROPIC_API_KEY is not set on the server.` |
| 504 `upstream_timeout` | No answer in 50 seconds, tried twice | `Claude took too long to answer. Try again.` |

Checks of the request, and "no such tool or prompt", come before the check for the key. A visitor who leaves early is not an error.

## Chat (`server/src/chat/runChat.js`)

1. Every call sends `model`, `max_tokens: 16000`, `output_config: {"effort":"medium"}`, `fallbacks: "default"`, the system prompt, the tools (without `$schema` in their input schema) and the messages, with the beta header `server-side-fallback-2026-07-01`. Timeout 50 seconds, one retry.
2. The prompt is trimmed. Exchanges are counted as user messages that are not only tool results.
3. While Claude asks for tools, all of them run, and their results go back in one user message. `is_error` is present only when true. At most 10 tool calls for one prompt: further ones get `Tool-call limit reached (10 per prompt).`, then Claude is asked once more with `tool_choice: {"type":"none"}` and `stopReason` is `tool_limit`.
4. `pause_turn` continues the conversation.
5. A refusal gives 200 with the reply `Claude declined this request (category).` and no new messages.
6. Message blocks pass through unchanged, also those the SDK does not know.

## Tools, prompt and resource

| Name | Title | Behaviour |
|---|---|---|
| `add` | Add numbers | The sum, written as JavaScript writes it |
| `get_time` | Get current time | `Tuesday, December 29, 2026 at 5:17:20 PM UTC`; default `UTC`; `Invalid timezone: X` as an error |
| `summarize_text` | Summarize text | Through Claude; `style` bullets, paragraph or one-line; `Summarization failed: …` |
| `ask_claude` | Ask Claude | Through Claude; `Request failed: …` |
| prompt `summarize` | Summarize text | One user message |
| resource `info://server` | Server info | JSON with name, runtime and uptime in seconds, indented by 2 |

1. Names, titles, descriptions, argument descriptions, defaults and limits are those of the Node files in `server/src/mcp/`.
2. Each tool, prompt and resource is one C# file in `server/Mcp/Tools/`, `Prompts/` or `Resources/`, found by its attribute. `EchoTool.cs.example` shows how.
3. Wrong arguments are an answer, not an exception, for `/mcp`, the playground and the chat alike: `MCP error -32602: Input validation error: Invalid arguments for tool add: Invalid input: expected number, received string at a`. Several problems are joined with a line break. The other two forms: `Too small: expected string to have >=1 characters at question` and `Invalid option: expected one of "bullets"|"paragraph"|"one-line" at style`.
4. A tool Claude invents gives the tool result `MCP error -32602: Tool nope not found`.

### Numbers as text

`JsNumber.ToText(double)`: C#'s shortest text that reads back the same, then JavaScript's form. `-0` is `0`. From 1e21 upwards and below 1e-6 with exponent as `1e+21`, `1e-7`; otherwise all digits, without exponent (`123456789012345680000`).

### Times as text

`JsTime.Format(Instant, string zone)`: English long date, `h:mm:ss AM/PM` with plain spaces, then the zone's short name:

1. `UTC` for UTC, GMT, Zulu and their other names (`Greenwich` alone gives `GMT`); any use of capitals is accepted.
2. `EST`/`EDT`, `CST`/`CDT`, `MST`/`MDT`, `PST`/`PDT`, `AST`/`ADT`, `AKST`/`AKDT`, `HAST`/`HADT`, `HST` only for the zones for which the recording has them.
3. Everything else: `GMT`, `GMT+4`, `GMT+5:30`. Ten zones around Portugal, the Canary Islands and Morocco say `GMT+0` instead of `GMT`, as in the recording.
4. Fixed offsets are accepted as Node does: `+04`, `+0400` and `+04:00` give `GMT+4`. Windows names, `GMT+4`, unknown and empty names are invalid.

`zones.json` holds the text of every zone at four moments, and the test compares them all.

## Pages (`server/src/routes/site.js`, `server/src/site/page.js`)

1. A page path matches `^/[A-Za-z0-9_\-/]*$`, has no `//`, and is not `/api…`, `/health`, `/mcp` or `/fft`.
2. The file is `WEB_ROOT/og<path>.html` without trailing slashes, else `WEB_ROOT/index.html`, else 404 as above.
3. The page and `boot-assets.json` are read for every request: the website is deployed on its own, without a restart of the server. Into the page go: the loader's style before `</head>`; its markup right after `<body…>`; `<script>window.__BOOT_ASSETS__=[…]</script>` when `boot-assets.json` has entries, with `<` written as `\u003c`; and `<script type="module" src="/boot/index.js"></script>` before the first `<script type="module"`, else before `</body>`. A missing or broken `boot-assets.json` still gives a page.
4. Headers: `text/html; charset=utf-8`, `Cache-Control: no-cache`.
5. Files in `/assets/`: `Cache-Control: public, max-age=31536000, immutable`. Other files: `public, max-age=0`. Both with `ETag`, `Last-Modified` and ranges.
6. **Scripts are `application/javascript; charset=utf-8`**: nginx compresses only that type. CSS, JSON, SVG and text files also carry the charset.
7. The server starts and answers the API when the website has not been built.

## Accepted differences

Nothing in the web client depends on these.

| Case | Node | C# |
|---|---|---|
| Broken JSON, an empty JSON body, a body above 1 MiB, an unknown content type on `/api` | 500 `internal_error` | 400 `invalid_request` with a clear message |
| `prompt` is a number; `history` is a text | Turned into a text or a list | 400 `body/prompt must be string` · `body/history must be array` |
| `/health/` | A page | The same as `/health` |
| An address with `//`, such as `/studio//x` | 500 `internal_error` | 404 |
| A wrong method on a known address | 404 | 404 or 405 |
| Missing argument of a prompt | The prefix `MCP error -32602: ` twice | Once |
| An unknown tool called directly on `/mcp` | A tool result with `isError` | A JSON-RPC error −32602 |
| Other API errors in the chat | Status and the whole JSON | Claude's error text only |
| Format of `ETag`; order of JSON fields; `$schema` in tool schemas; the capabilities list in MCP's `initialize` | | Different, same meaning |
| Broken JSON on `/mcp` | 500 `internal_error` | 400 with a JSON-RPC error |
| Titles in the lists of MCP | `title` | `title`, and the same again in `annotations`; `prompts/get` also has the description |
| Wording of MCP's own errors | `Method not found` | `Method 'x' is not available.`; the 406 answer says `charset=utf-8` |
| Cache-Control of the answers on `/mcp` | `no-cache, no-transform` | `no-store, no-cache` |
| Time zone data | 2026e, inside Node | 2026f, inside NodaTime: Cuba keeps summer time in the winter of 2026 |
| `runtime` in server info | `Node v22…` | `.NET 11…` |
| `Vary: Origin` | On every answer when CORS is on | Where ASP.NET Core adds it |

## `BrainHarness.Server --check`

Prints and exits without opening a port:

```text
Sound:   22050 Hz, window 512, hop 256 (86.1 spectra a second, 257 values)
FFT:     FFTW 3.3.10 (fftw-3.3.10-sse2-avx)
ffmpeg:  ffmpeg 6.1.1 (ffmpeg)
Limits:  16 connections, 60 s idle, 65536 bytes a message, 131072 bytes waiting
Website: /var/www/brain-harness/web-client (index.html found)
Claude:  claude-sonnet-5-5, key set
Listens: 127.0.0.1:3000
```

Exit code 0 when FFTW, ffmpeg and the website's `index.html` were found, otherwise 1 with the problem on its own line. The key itself is never printed. Values from the environment are marked `(env)`.
