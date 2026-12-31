using System.Text.RegularExpressions;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Net.Http.Headers;

namespace BrainHarness.Server.Site;

/// <summary>
/// The website: files from server/public/ and from the built web client, and its pages (server-http.md § Pages).
/// Everything is read for every request, because the website is deployed on its own, without a restart of the server.
/// </summary>
internal static partial class SiteEndpoints
{
    private static readonly FileExtensionContentTypeProvider Types = new();

    public static void MapSite(this WebApplication app, ServerOptions options) =>
        app.MapFallback("{*path}", async context =>
        {
            if (HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method))
            {
                if (PageFiles(Errors.PathOf(context)) is { } files)
                {
                    foreach (var file in files)
                    {
                        if (await ReadOrNull(Path.Combine(options.WebRoot, file)) is not { } page) continue;
                        var assets = PageBuilder.Assets(await ReadOrNull(Path.Combine(options.WebRoot, "boot-assets.json")));
                        context.Response.Headers.CacheControl = "no-cache";
                        context.Response.ContentType = "text/html; charset=utf-8";
                        await context.Response.WriteAsync(PageBuilder.Build(page, assets), context.RequestAborted);
                        return;
                    }
                }
                else if ((FindFile(options.PublicDir, context.Request.Path) ?? FindFile(options.WebRoot, context.Request.Path)) is { } found)
                {
                    await SendFile(context, found);
                    return;
                }
            }
            await Errors.NotFound(context);
        });

    /// <summary>The files that may hold the page for an address, or null when it is not a page.</summary>
    internal static string[]? PageFiles(string path)
    {
        if (!PagePath().IsMatch(path) || path.Contains("//") || NotPages().IsMatch(path)) return null;
        var clean = path.TrimEnd('/');
        return clean == "" ? ["index.html"] : [$"og{clean}.html", "index.html"]; // og/: pages with their own link preview
    }

    private static async Task SendFile(HttpContext context, FileInfo file)
    {
        if (!Types.TryGetContentType(file.Name, out var type)) type = "application/octet-stream";
        // nginx compresses scripts only when they are called application/javascript
        if (type == "text/javascript") type = "application/javascript";
        if (type.StartsWith("text/") || type is "application/javascript" or "application/json") type += "; charset=utf-8";

        // Built files in assets/ have the content's fingerprint in their names
        var forever = file.FullName.Contains($"{Path.DirectorySeparatorChar}assets{Path.DirectorySeparatorChar}");
        context.Response.Headers.CacheControl = forever ? "public, max-age=31536000, immutable" : "public, max-age=0";
        var changed = new DateTimeOffset(file.LastWriteTimeUtc);
        var tag = new EntityTagHeaderValue($"\"{file.Length:x}-{changed.ToUnixTimeMilliseconds():x}\"", isWeak: true);
        await TypedResults.PhysicalFile(file.FullName, type, null, changed, tag, enableRangeProcessing: true).ExecuteAsync(context);
    }

    /// <summary>A file inside <paramref name="folder"/>, never outside.</summary>
    private static FileInfo? FindFile(string folder, PathString path)
    {
        var relative = path.Value?.TrimStart('/');
        if (string.IsNullOrEmpty(relative) || relative.AsSpan().ContainsAny("\\:\0") || relative.Contains("//")) return null;
        var root = Path.GetFullPath(folder) + Path.DirectorySeparatorChar;
        var file = new FileInfo(Path.GetFullPath(Path.Combine(root, relative)));
        return file.FullName.StartsWith(root, StringComparison.Ordinal) && file.Exists ? file : null;
    }

    private static async Task<string?> ReadOrNull(string path)
    {
        try
        {
            return await File.ReadAllTextAsync(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>No dots: a path with a file extension is a file.</summary>
    [GeneratedRegex(@"^/[A-Za-z0-9_\-/]*\z")]
    private static partial Regex PagePath();

    [GeneratedRegex(@"^/(api(/|\z)|health\z|mcp\z|fft\z)")]
    private static partial Regex NotPages();
}
