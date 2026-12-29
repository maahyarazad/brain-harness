using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace BrainHarness.Server.Site;

/// <summary>
/// The website's page with the loading screen put in, so that it is shown from the first byte, before any of the app's
/// code has downloaded (server-http.md § Pages, point 3). Its scripts are in server/public/boot/.
/// </summary>
internal static partial class PageBuilder
{
    private const string ModuleScript = "<script type=\"module\"";
    private static readonly string Style = $"<style>\n{Embedded("loader.css")}\n    </style>";
    private static readonly string Markup = Embedded("loader.html");

    public static string Build(string page, JsonArray assets)
    {
        var html = page.Contains("</head>") ? ReplaceFirst(page, "</head>", $"  {Style}\n  </head>") : Style + page;
        html = Body().Match(html) is { Success: true } body
            ? html.Insert(body.Index + body.Length, $"\n    {Markup}")
            : Markup + html;

        // "<" is written as a code, so that no address can end the script
        var list = assets.Count > 0 ? $"<script>window.__BOOT_ASSETS__={Json.Text(assets).Replace("<", "\\u003c")}</script>\n    " : "";
        var scripts = $"{list}<script type=\"module\" src=\"/boot/index.js\"></script>\n    ";
        return html.IndexOf(ModuleScript, StringComparison.Ordinal) is var first and >= 0
            ? html.Insert(first, scripts)
            : ReplaceFirst(html, "</body>", $"{scripts}</body>");
    }

    /// <summary>The list in boot-assets.json. A missing or broken one still gives a page.</summary>
    public static JsonArray Assets(string? json)
    {
        try
        {
            return json is null ? [] : JsonNode.Parse(json) as JsonArray ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private static string ReplaceFirst(string text, string old, string changed) =>
        text.IndexOf(old, StringComparison.Ordinal) is var at and >= 0 ? string.Concat(text.AsSpan(0, at), changed, text.AsSpan(at + old.Length)) : text;

    private static string Embedded(string name)
    {
        using var reader = new StreamReader(typeof(PageBuilder).Assembly.GetManifestResourceStream(name)!);
        return reader.ReadToEnd().ReplaceLineEndings("\n").TrimEnd('\n');
    }

    [GeneratedRegex("<body[^>]*>")]
    private static partial Regex Body();
}
