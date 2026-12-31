#!/usr/bin/env node
// Records what the Node server answered, so the C# server can be compared with it (specs/008-csharp-maui, research R2,
// data-model.md § 7). Needs Node 22 and the compiled fft (npm run build:fft); no network and no key.
//
// Kept to read. It runs only in server/test/manual/ of the commit in source.json (README.md):
//   node server/test/manual/record.mjs
//
// Runs the real server code against the stand-in website in tests/Server.Tests/Site, with a scripted Claude and the clock
// fixed at NOW, and writes tests/Server.Tests/Recorded/.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mock } from "node:test";
import { fileURLToPath } from "node:url";

const NOW = "2026-12-29T17:17:20Z";
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const outDir = path.join(repo, "tests/Server.Tests/Recorded");
const webRoot = path.join(repo, "tests/Server.Tests/Site");

// Nothing of this computer's settings may reach the recording (the server reads them when it is imported).
for (const name of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "ANTHROPIC_MODEL", "CORS_ORIGIN", "WEB_ROOT", "HOST", "PORT", "SAMPLE_RATE", "MAX_CONNECTIONS", "IDLE_TIMEOUT_MS", "FFT_BIN", "FFMPEG_BIN"]) delete process.env[name];

const { default: Anthropic } = await import("@anthropic-ai/sdk");
const { buildApp } = await import("../../src/app.js");
const { setAnthropicClient } = await import("../../src/anthropic.js");
const getTime = await import("../../src/mcp/tools/getTime.js");
const { fakeAnthropic, message, text } = await import("../helpers/fakeAnthropic.js");
const { paritySignal, PARITY_SAMPLES } = await import("../../../web-client/src/studio/audio/analysis/testSignal.js");

mock.timers.enable({ apis: ["Date"], now: new Date(NOW) });
mkdirSync(outDir, { recursive: true });
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const save = (file, value) => writeFileSync(path.join(outDir, file), typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n");

// ---- one request -----------------------------------------------------------------------------------------------------

const KEPT_HEADERS = /^(content-type|cache-control|content-range|access-control-allow-.*)$/;
const ORIGIN = "https://app.example";

/** `body` is sent as it is when it is a text, else as JSON. `large` stands for a long text that is not worth writing down. */
async function ask(app, { method = "GET", path: url, headers = {}, body, large }) {
  const request = { method, path: url, headers: { ...headers } };
  let payload;
  if (large) {
    request.large = large;
    payload = large.before + large.repeat.repeat(large.count) + large.after;
  } else if (body !== undefined) {
    payload = typeof body === "string" ? body : JSON.stringify(body);
    request.body = payload;
  }
  if (payload !== undefined && !("content-type" in request.headers)) request.headers["content-type"] = "application/json";
  const res = await app.inject({ method, url, headers: request.headers, payload });
  const kept = Object.fromEntries(Object.entries(res.headers).filter(([name]) => KEPT_HEADERS.test(name)).map(([name, v]) => [name, String(v)]).sort());
  const binary = /^image\/png/.test(kept["content-type"] ?? "");
  const response = { status: res.statusCode, headers: kept };
  if (method === "HEAD") response.body = ""; // inject shows a body that a real connection does not send
  else if (binary) response.bodyBase64 = res.rawPayload.toString("base64");
  else response.body = res.body.replace(/(\\?"uptimeSeconds\\?": ?)\d+/, "$10");
  return { request, response };
}

const post = (url, body, more = {}) => ({ method: "POST", path: url, body, ...more });
const tool = (name, args) => post(`/api/tools/${name}`, { arguments: args });

// ---- http.json -------------------------------------------------------------------------------------------------------

const turns = (n) => Array.from({ length: n }, (_, i) => [{ role: "user", content: `q${i}` }, { role: "assistant", content: [text(`a${i}`)] }]).flat();
const HTTP = {
  "health: GET": { path: "/health" },
  "health: HEAD": { method: "HEAD", path: "/health" },
  "health: POST": { method: "POST", path: "/health" },
  "health: trailing slash": { path: "/health/" },
  "mcp: GET": { path: "/mcp" },
  "mcp: DELETE": { method: "DELETE", path: "/mcp" },
  "mcp: PUT": { method: "PUT", path: "/mcp" },
  "fft: without upgrade": { path: "/fft" },
  "api: unknown address": { path: "/api/nope" },
  "api: GET chat": { path: "/api/chat" },
  "api: capabilities": { path: "/api/capabilities" },

  "chat: broken JSON": post("/api/chat", '{"prompt": "hi"'),
  "chat: no body": { method: "POST", path: "/api/chat" },
  "chat: empty JSON body": { method: "POST", path: "/api/chat", body: "", headers: { "content-type": "application/json" } },
  "chat: plain text": post("/api/chat", "hello", { headers: { "content-type": "text/plain" } }),
  "chat: XML": post("/api/chat", "<prompt>hi</prompt>", { headers: { "content-type": "application/xml" } }),
  "chat: an array": post("/api/chat", ["hi"]),
  "chat: no prompt": post("/api/chat", {}),
  "chat: empty prompt": post("/api/chat", { prompt: "   " }),
  "chat: a number as prompt": post("/api/chat", { prompt: 5 }),
  "chat: a text as history": post("/api/chat", { prompt: "hi", history: "nope" }),
  "chat: a number inside history": post("/api/chat", { prompt: "hi", history: [5] }),
  "chat: over 1 MiB": post("/api/chat", undefined, { large: { before: '{"prompt":"', repeat: "x", count: 1048576, after: '"}' } }),
  "chat: 20 exchanges": post("/api/chat", { prompt: "one more", history: turns(20) }),
  "chat: no key": post("/api/chat", { prompt: "hi", history: [] }),

  "tool: add 2 + 3": tool("add", { a: 2, b: 3 }),
  "tool: add 0.1 + 0.2": tool("add", { a: 0.1, b: 0.2 }),
  "tool: add 1e21 + 1": tool("add", { a: 1e21, b: 1 }),
  "tool: add with a wrong type": tool("add", { a: "2", b: 3 }),
  "tool: add with a missing argument": tool("add", { a: 2 }),
  "tool: add with no body": { method: "POST", path: "/api/tools/add" },
  "tool: add with arguments as text": tool("add", "x"),
  "tool: get_time": tool("get_time", {}),
  "tool: get_time for Asia/Dubai": tool("get_time", { timezone: "Asia/Dubai" }),
  "tool: get_time for a wrong zone": tool("get_time", { timezone: "Mars/Base" }),
  "tool: summarize_text with a wrong style": tool("summarize_text", { text: "A long article.", style: "poem" }),
  "tool: summarize_text without a key": tool("summarize_text", { text: "A long article." }),
  "tool: ask_claude with an empty question": tool("ask_claude", { question: "" }),
  "tool: unknown": tool("nope", {}),
  "prompt: summarize without a key": post("/api/prompts/summarize", { arguments: { text: "A long article." } }),
  "prompt: summarize without its text": post("/api/prompts/summarize", { arguments: {} }),
  "prompt: unknown": post("/api/prompts/nope", { arguments: {} }),

  ...Object.fromEntries(
    ["/", "/studio", "/studio/", "/studio/julia", "/studio/julia?p=1&x=a%20b", "/playground", "/apix", "/studio//x", "/studio/a.b", "/boot/index.js", "/logo.png", "/index.html", "/boot-assets.json", "/robots.txt", "/assets/app-12345678.js", "/assets/app-12345678.css", "/assets/app-12345678.svg", "/assets/missing.js", "/../package.json", "/%2e%2e/package.json", "/assets/..%2f..%2fpackage.json"].map((p) => [`site: ${p}`, { path: p }]),
  ),
  "site: HEAD /studio": { method: "HEAD", path: "/studio" },
  "site: POST /studio": { method: "POST", path: "/studio" },
  "site: /logo.png with a range": { path: "/logo.png", headers: { range: "bytes=0-9" } },

  "cors: preflight": { cors: ORIGIN, method: "OPTIONS", path: "/api/chat", headers: { origin: ORIGIN, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } },
  "cors: the allowed origin": { cors: ORIGIN, path: "/health", headers: { origin: ORIGIN } },
  "cors: another origin": { cors: ORIGIN, path: "/health", headers: { origin: "https://evil.example" } },
};

async function recordHttp() {
  setAnthropicClient(null);
  const entries = [];
  for (const [name, { cors, ...request }] of Object.entries(HTTP)) {
    const app = buildApp({ logger: false, corsOrigins: cors ? [cors] : [], webRoot });
    entries.push({ name, ...(cors ? { cors } : {}), ...(await ask(app, request)) });
    await app.close();
  }
  save("http.json", entries);
}

// ---- chat.json -------------------------------------------------------------------------------------------------------

/** Ids that are the same in every recording. */
const use = (id, name, input) => ({ type: "tool_use", id: `toolu_${id}`, name, input });
const apiError = (status, type, msg) => ({ error: { status, body: { type: "error", error: { type, message: msg } } } });
const TIMEOUT = { error: "timeout" };
const LOST = { error: "connection" };

/** What the Anthropic SDK throws for a scripted error. */
function sdkError({ error }) {
  if (error === "timeout") return new Anthropic.APIConnectionTimeoutError();
  if (error === "connection") return new Anthropic.APIConnectionError({});
  return Anthropic.APIError.generate(error.status, error.body, undefined, new Headers());
}

const chat = (prompt, history = []) => post("/api/chat", { prompt, history });
const refusal = (category) => message([], "refusal", category === undefined ? {} : { stop_details: { type: "refusal", category } });
const ERRORS = {
  "error 400": apiError(400, "invalid_request_error", "messages: text content blocks must be non-empty"),
  "error 401": apiError(401, "authentication_error", "invalid x-api-key"),
  "error 429": apiError(429, "rate_limit_error", "This request would exceed your rate limit"),
  "error 529": apiError(529, "overloaded_error", "Overloaded"),
  "a timeout": TIMEOUT,
  "a lost connection": LOST,
};
const UNKNOWN_BLOCKS = [
  { type: "thinking", thinking: "Let me see…", signature: "c2lnbmF0dXJl+/=" },
  { type: "a_new_block", nested: { list: [1, 2.5, null, true], text: "<ünïcode> & \"quotes\" 🎵" } },
  { type: "text", text: "Done.", citations: null },
];

const CHAT = {
  "calls get_time, then answers": [[message([use(1, "get_time", { timezone: "Asia/Dubai" })], "tool_use"), message([text("It is late evening in Dubai.")])], chat("What time is it in Dubai?")],
  "two tools at once": [[message([use(1, "add", { a: 1, b: 2 }), use(2, "add", { a: 3, b: 4 })], "tool_use"), message([text("3 and 7")])], chat("two sums")],
  "an unknown tool": [[message([use(1, "nope", {})], "tool_use"), message([text("Sorry.")])], chat("x")],
  "the 11th tool call is refused": [
    [...Array.from({ length: 5 }, (_, i) => message([use(2 * i + 1, "add", { a: i, b: 1 }), use(2 * i + 2, "add", { a: i, b: 2 })], "tool_use")), message([use(11, "add", { a: 9, b: 9 })], "tool_use"), message([text("I stopped after 10 tool calls.")])],
    chat("keep adding"),
  ],
  "a refusal with a category": [[refusal("cyber")], chat("x")],
  "a refusal without a category": [[refusal()], chat("x")],
  "no key": [null, chat("hi")],
  "an empty prompt": [[], chat("   ")],
  "a text as history": [[], chat("hi", "nope")],
  "the 21st prompt": [[], chat("one more", turns(20))],
  "history goes to Claude unchanged": [
    [message([text("Tokyo is 5 hours ahead.")])],
    chat("  now convert that to Tokyo time \n", [{ role: "user", content: "What time is it in Dubai?" }, { role: "assistant", content: [{ type: "thinking", thinking: "", signature: "sig" }, text("4 PM.")] }]),
  ],
  "unknown blocks and signatures": [[message([...UNKNOWN_BLOCKS, use(1, "add", { a: 1, b: 1 })], "tool_use"), message(UNKNOWN_BLOCKS)], chat("x")],
  "several texts in one answer": [[message([text("one"), text("two")], "max_tokens")], chat("x")],
  "pause_turn": [[message([text("Still working")], "pause_turn"), message([text("Finished")])], chat("x")],
  "wrong arguments": [[message([use(1, "add", { a: "one" }), use(2, "ask_claude", { question: "" }), use(3, "summarize_text", { text: "x", style: "poem" })], "tool_use"), message([text("Sorry.")])], chat("x")],
  "a wrong time zone": [[message([use(1, "get_time", { timezone: "Mars/Base" })], "tool_use"), message([text("Sorry.")])], chat("x")],
  "a tool that asks Claude": [[message([use(1, "ask_claude", { question: "Why?" })], "tool_use"), message([text("Because.")]), message([text("It said: Because.")])], chat("ask yourself")],
  ...Object.fromEntries(Object.entries(ERRORS).map(([name, reply]) => [name, [[reply], chat("x")]])),
};
const TOOLS_WITH_CLAUDE = {
  summarize: post("/api/prompts/summarize", { arguments: { text: "A long article." } }),
  summarize_text: tool("summarize_text", { text: "A long article.", style: "one-line" }),
  "summarize_text by default": tool("summarize_text", { text: "A long article." }),
  ask_claude: tool("ask_claude", { question: "Why?" }),
};
for (const [name, request] of Object.entries(TOOLS_WITH_CLAUDE)) {
  CHAT[`${name}: an answer`] = [[message([text("- one\n- two"), text("- three")])], request];
  CHAT[`${name}: a refusal`] = [[refusal("bio")], request];
  for (const [error, reply] of Object.entries(ERRORS)) CHAT[`${name}: ${error}`] = [[reply], request];
}

async function recordChat() {
  const entries = [];
  for (const [name, [claudeReplies, request]] of Object.entries(CHAT)) {
    const fake = claudeReplies && fakeAnthropic(claudeReplies);
    if (fake) {
      const answer = fake.beta.messages.create;
      fake.beta.messages.create = async (params) => {
        const reply = await answer(params);
        if (reply.error) throw sdkError(reply);
        return structuredClone(reply);
      };
    }
    setAnthropicClient(fake);
    const app = buildApp({ logger: false, corsOrigins: [], webRoot });
    const { request: sent, response } = await ask(app, request);
    await app.close();
    entries.push({ name, claudeReplies, request: sent, claudeRequests: fake?.calls ?? [], response });
  }
  setAnthropicClient(null);
  save("chat.json", entries);
}

// ---- mcp.json --------------------------------------------------------------------------------------------------------

const rpc = (method, params, more = {}) => ({
  method: "POST",
  path: "/mcp",
  headers: { accept: "application/json, text/event-stream", "content-type": "application/json", ...more.headers },
  body: { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) },
});
const MCP = {
  initialize: rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "recorder", version: "1.0.0" } }),
  "tools/list": rpc("tools/list"),
  "prompts/list": rpc("prompts/list"),
  "resources/list": rpc("resources/list"),
  "resources/read info://server": rpc("resources/read", { uri: "info://server" }),
  "add 2 + 3": rpc("tools/call", { name: "add", arguments: { a: 2, b: 3 } }),
  "add with wrong arguments": rpc("tools/call", { name: "add", arguments: { a: "2" } }),
  get_time: rpc("tools/call", { name: "get_time", arguments: { timezone: "Asia/Kolkata" } }),
  "an unknown tool": rpc("tools/call", { name: "nope", arguments: {} }),
  "summarize with its text": rpc("prompts/get", { name: "summarize", arguments: { text: "A long article." } }),
  "summarize without its text": rpc("prompts/get", { name: "summarize", arguments: {} }),
  "an unknown method": rpc("nope/nope"),
  "broken JSON": { ...rpc("tools/list"), body: '{"jsonrpc":"2.0",' },
  "a wrong Accept": rpc("tools/list", undefined, { headers: { accept: "application/json" } }),
};

async function recordMcp() {
  setAnthropicClient(null);
  const entries = [];
  for (const [name, request] of Object.entries(MCP)) {
    const app = buildApp({ logger: false, corsOrigins: [], webRoot });
    entries.push({ name, ...(await ask(app, request)) });
    await app.close();
  }
  save("mcp.json", entries);
}

// ---- zones.json, numbers.json ----------------------------------------------------------------------------------------

const INSTANTS = ["2026-01-15T12:00:00Z", "2026-03-29T01:30:00Z", "2026-07-15T00:05:09Z", NOW];
const OLD_ZONES =
  "UTC GMT Zulu UCT Universal Greenwich Etc/UTC Etc/GMT Etc/UCT Etc/Zulu Etc/Universal Etc/Greenwich Etc/GMT0 Etc/GMT+0 Etc/GMT-0 GMT0 GMT+0 GMT-0 " +
  "Etc/GMT+5 Etc/GMT+12 Etc/GMT-1 Etc/GMT-14 US/Pacific US/Eastern US/Central US/Mountain US/Alaska US/Hawaii US/Arizona US/Michigan US/Aleutian US/Samoa US/East-Indiana US/Indiana-Starke " +
  "Canada/Atlantic Canada/Central Canada/Eastern Canada/Mountain Canada/Newfoundland Canada/Pacific Canada/Saskatchewan Canada/Yukon " +
  "Asia/Kolkata Asia/Calcutta Asia/Katmandu Asia/Kathmandu Asia/Saigon Asia/Ho_Chi_Minh Asia/Rangoon Asia/Yangon Europe/Kiev Europe/Kyiv Atlantic/Faeroe Atlantic/Faroe " +
  "EST EST5EDT CST6CDT MST MST7MDT PST8PDT HST CET EET MET WET GB Eire Japan Singapore Hongkong Israel Turkey Egypt Iran Cuba Jamaica Navajo NZ NZ-CHAT PRC ROC ROK Poland Portugal Iceland Libya Kwajalein W-SU " +
  "Brazil/East Brazil/West Brazil/Acre Mexico/General Mexico/BajaNorte Chile/Continental Chile/EasterIsland Australia/ACT Australia/NSW Australia/North Australia/Queensland Australia/South Australia/Tasmania Australia/Victoria Australia/West " +
  "America/Buenos_Aires America/Indianapolis America/Louisville America/Godthab America/Nuuk Pacific/Samoa Pacific/Enderbury Pacific/Kanton asia/dubai utc us/pacific EUROPE/PARIS";

async function recordZones() {
  const zones = {};
  for (const zone of [...new Set([...Intl.supportedValuesOf("timeZone"), ...OLD_ZONES.split(" ")])].sort()) {
    zones[zone] = [];
    for (const instant of INSTANTS) {
      mock.timers.setTime(new Date(instant).getTime());
      const result = await getTime.handler({ timezone: zone });
      if (result.isError) throw new Error(`Node does not know ${zone}`);
      zones[zone].push(result.content[0].text);
    }
  }
  mock.timers.setTime(new Date(NOW).getTime());
  save("zones.json", { instants: INSTANTS, zones });
}

/** A 32-bit PRNG with a fixed seed (mulberry32), as in testSignal.js. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function recordNumbers() {
  const pairs = [[-0, -0], [0.1, 0.2], [1e21, 0], [1e21, 1], [1e-7, 0], [1e-6, 0], [123456789012345680000, 0], [999999999999999900000, 0], [5e-324, 0], [Number.MAX_VALUE, 0], [1 / 3, 0], [-1.5, 0], [100, 0], [2, 3]];
  const next = random(2026);
  for (let i = 0; i < 200; i++) {
    const value = () => (next() - 0.5) * 10 ** Math.floor(next() * (i % 2 ? 60 : 12) - (i % 2 ? 30 : 6));
    pairs.push(i % 4 ? [value(), value()] : [Math.round(value() * 100) / 100, Math.round(value() * 100) / 100]);
  }
  const json = (v) => (Object.is(v, -0) ? "-0" : JSON.stringify(v)); // JSON.stringify writes 0
  save("numbers.json", `[\n${pairs.map(([a, b]) => `  [${json(a)}, ${json(b)}, ${JSON.stringify(String(a + b))}]`).join(",\n")}\n]\n`);
}

// ---- fft-512.f32 -----------------------------------------------------------------------------------------------------

function recordFft() {
  const [size, hop] = [512, 256];
  const signal = Buffer.from(paritySignal().buffer);
  const run = spawnSync(path.join(repo, "fft"), [String(size), String(hop)], { input: signal, maxBuffer: 1 << 26 });
  if (run.error || run.status !== 0) throw run.error ?? new Error(`fft ended with ${run.status}: ${run.stderr}`);
  const bins = size / 2 + 1;
  const spectra = Math.floor(PARITY_SAMPLES / hop);
  if (run.stdout.length !== spectra * bins * 4) throw new Error(`expected ${spectra} spectra, got ${run.stdout.length} bytes`);
  writeFileSync(path.join(outDir, "fft-512.f32"), run.stdout);
  save("fft-512.json", { size, hop, spectra, bins, sha256: sha256(run.stdout), signal: "paritySignal@1", signalSha256: sha256(signal), fftC: sha256(readFileSync(path.join(repo, "fft.c"))) });
}

await recordHttp();
await recordChat();
await recordMcp();
await recordZones();
recordNumbers();
recordFft();
save("source.json", { commit: execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(), node: process.version, now: NOW });
console.log(`recorded in ${path.relative(process.cwd(), outDir)}`);
process.exit(0);
