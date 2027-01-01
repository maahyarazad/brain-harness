using System.Net;
using System.Net.Sockets;
using System.Text;
using BrainHarness.Server.Site;
using BrainHarness.Server.Tests.Helpers;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>What the recording cannot show: a website that changes, is missing, or is attacked.</summary>
public sealed class SiteTests : IAsyncDisposable
{
    private readonly string _parent = Directory.CreateTempSubdirectory("site-").FullName;
    private string Site => Path.Combine(_parent, "site");
    private string Public => Path.Combine(_parent, "public");
    private ServerOptions Options => TestServer.Options with { WebRoot = Site, PublicDir = Public };

    public SiteTests()
    {
        Directory.CreateDirectory(Path.Combine(Site, "assets"));
        Directory.CreateDirectory(Public);
        File.WriteAllText(Path.Combine(_parent, "secret.txt"), "SECRET");
        Write("index.html", "<html><head><title>One</title></head><body class=\"x\"><div id=\"root\"></div></body></html>");
    }

    public ValueTask DisposeAsync()
    {
        Directory.Delete(_parent, recursive: true);
        return ValueTask.CompletedTask;
    }

    private void Write(string file, string text) => File.WriteAllText(Path.Combine(Site, file), text);

    [Fact]
    public async Task Without_a_built_website_the_rest_works()
    {
        await using var server = await TestServer.Start(TestServer.Options with { WebRoot = Path.Combine(_parent, "nowhere") });
        Assert.Equal(HttpStatusCode.NotFound, (await server.Get("/studio")).Status);
        Assert.Equal(HttpStatusCode.OK, (await server.Get("/boot/index.js")).Status);
        Assert.Equal(HttpStatusCode.OK, (await server.Get("/health")).Status);
        Assert.Equal(HttpStatusCode.OK, (await server.Get("/api/capabilities")).Status);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("not json")]
    [InlineData("{}")]
    [InlineData("[]")]
    public async Task A_missing_or_broken_list_of_assets_still_gives_a_page(string? list)
    {
        if (list is not null) Write("boot-assets.json", list);
        await using var server = await TestServer.Start(Options);
        var (status, page) = await server.Get("/");
        Assert.Equal(HttpStatusCode.OK, status);
        Assert.DoesNotContain("__BOOT_ASSETS__", page);
        Assert.Contains("<body class=\"x\">\n    <div id=\"boot-loader\"", page);
        Assert.Contains("<script type=\"module\" src=\"/boot/index.js\"></script>\n    </body>", page); // no script of its own in this page
    }

    [Fact]
    public async Task A_new_website_is_used_without_a_restart()
    {
        await using var server = await TestServer.Start(Options);
        Assert.Contains("<title>One</title>", (await server.Get("/")).Body);
        Write("index.html", "<html><head><title>Two</title></head><body></body></html>");
        Assert.Contains("<title>Two</title>", (await server.Get("/")).Body);
    }

    [Fact]
    public async Task The_servers_own_files_win()
    {
        Write("a.txt", "website");
        File.WriteAllText(Path.Combine(Public, "a.txt"), "server");
        await using var server = await TestServer.Start(Options);
        Assert.Equal("server", (await server.Get("/a.txt")).Body);
    }

    [Fact]
    public async Task An_unchanged_file_is_not_sent_again()
    {
        Write("a.txt", "text");
        await using var server = await TestServer.Start(Options);
        using var first = await server.Send("GET", "/a.txt");
        Assert.NotNull(first.Content.Headers.LastModified);
        using var second = await server.Send("GET", "/a.txt", headers: ("if-none-match", first.Headers.ETag!.ToString()));
        Assert.Equal(HttpStatusCode.NotModified, second.StatusCode);
    }

    [Theory]
    [InlineData("/../secret.txt")]
    [InlineData("/assets/../../secret.txt")]
    [InlineData("/%2e%2e/secret.txt")]
    [InlineData("/..%2fsecret.txt")]
    [InlineData("/assets/..%2f..%2fsecret.txt")]
    [InlineData("/..%5csecret.txt")]
    [InlineData("/..\\secret.txt")]
    [InlineData("/%252e%252e/secret.txt")]
    [InlineData("//secret.txt")]
    [InlineData("/a.txt%00.js")]
    [InlineData("/index.html::$DATA")]
    public async Task No_path_leaves_the_two_folders(string path)
    {
        await using var server = await TestServer.Start(Options);
        var answer = await Raw(server.Address.Port, path);
        Assert.DoesNotContain("SECRET", answer);
        Assert.Matches("^HTTP/1.1 (404|400)", answer);
    }

    /// <summary>A request as an attacker writes it: HttpClient would tidy up the path.</summary>
    private static async Task<string> Raw(int port, string path)
    {
        using var client = new TcpClient();
        await client.ConnectAsync(IPAddress.Loopback, port);
        await using var stream = client.GetStream();
        await stream.WriteAsync(Encoding.ASCII.GetBytes($"GET {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n"));
        return await new StreamReader(stream).ReadToEndAsync();
    }

    [Fact]
    public void Pages_and_files_are_told_apart()
    {
        Assert.Equal(["index.html"], SiteEndpoints.PageFiles("/")!);
        Assert.Equal(["og/studio/julia.html", "index.html"], SiteEndpoints.PageFiles("/studio/julia")!);
        Assert.Equal(["og/studio.html", "index.html"], SiteEndpoints.PageFiles("/studio/")!);
        Assert.Equal(["og/library.html", "index.html"], SiteEndpoints.PageFiles("/library")!);
        Assert.Equal(["og/library/julia.html", "index.html"], SiteEndpoints.PageFiles("/library/julia")!);
        Assert.Equal(["og/wiki.html", "index.html"], SiteEndpoints.PageFiles("/wiki")!);
        Assert.Equal(["og/wiki/boids.html", "index.html"], SiteEndpoints.PageFiles("/wiki/boids")!);
        Assert.All(["/api/chat", "/api", "/health", "/mcp", "/fft", "/a.png", "/a b", "/a//b", "/%2e%2e/x", "/a\n"], path => Assert.Null(SiteEndpoints.PageFiles(path)));
    }
}
