using System.Text;
using BrainHarness.App.Bridge;
using BrainHarness.App.Files;
using Xunit;

namespace BrainHarness.App.Tests;

public sealed class FileTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("app-files-").FullName;
    private readonly Inbox _inbox = new();
    private long _free = long.MaxValue;
    private readonly FileReceiver _receiver;

    public FileTests() => _receiver = new(new FolderFileSaver(_ => new(Path.Combine(_folder, "Studio"), @"Pictures\Studio"), _ => _free), _inbox.Add);

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private string[] Saved => [.. Directory.EnumerateFiles(_folder, "*", SearchOption.AllDirectories).Select(f => Path.GetFileName(f)).Order(StringComparer.Ordinal)];

    private async Task<Done> DoneAsync(long id)
    {
        await Wait.Until(() => _inbox.Of<Done>().Any(d => d.Id == id));
        return _inbox.Of<Done>().Single(d => d.Id == id);
    }

    private static string Base64(string text) => Convert.ToBase64String(Encoding.UTF8.GetBytes(text));

    private Task<Done> SaveAsync(long id, string name, string text)
    {
        _receiver.Start(new(id, name, "image/png", Encoding.UTF8.GetByteCount(text)));
        _receiver.Piece(new(id, 0, Base64(text)));
        _receiver.End(new(id));
        return DoneAsync(id);
    }

    [Fact]
    public async Task The_path_of_a_finished_file_is_told_but_not_of_a_cancelled_one()
    {
        var told = new List<string>();
        var saver = new FolderFileSaver(_ => new(_folder, "Pictures/Studio"), saved: told.Add);
        await using (var cancelled = await saver.CreateAsync("a.png", "image/png", 1, CancellationToken.None)) await cancelled.WriteAsync(new byte[1]);
        Assert.Empty(told);
        for (var i = 0; i < 2; i++)
        {
            await using var file = await saver.CreateAsync("a.png", "image/png", 1, CancellationToken.None);
            await file.FinishAsync();
        }
        Assert.Equal([Path.Combine(_folder, "a.png"), Path.Combine(_folder, "a (2).png")], told); // Android's gallery needs the real name
    }

    [Theory]
    [InlineData("julia-20261229-181500.png", "julia-20261229-181500.png")]
    [InlineData(@"..\..\x", "x")]
    [InlineData("../../etc/passwd", "passwd")]
    [InlineData(@"C:\Windows\a.png", "a.png")]
    [InlineData("a:b.png", "a_b.png")]
    [InlineData("a<b>c\"d|e?f*g.png", "a_b_c_d_e_f_g.png")]
    [InlineData("tab\tnul\0.png", "tab_nul_.png")]
    [InlineData("gnp.\u202Eexe.png", "gnp._exe.png")] // turns the text around on the screen
    [InlineData("  a.png. . ", "a.png")]
    [InlineData("..", "file")]
    [InlineData("", "file")]
    [InlineData("folder/", "file")]
    [InlineData("CON", "_CON")]
    [InlineData("nul.png", "_nul.png")]
    [InlineData("com1.tar.gz", "_com1.tar.gz")]
    [InlineData("console.png", "console.png")]
    [InlineData("Größe 😀.png", "Größe 😀.png")]
    public void Names_are_made_safe(string name, string safe) => Assert.Equal(safe, FileNames.Safe(name));

    [Fact]
    public void Long_names_keep_their_extension_and_whole_characters()
    {
        var name = FileNames.Safe(string.Concat(Enumerable.Repeat("😀", 200)) + ".vizstudio.json");
        Assert.InRange(Encoding.UTF8.GetByteCount(name), 190, 200);
        Assert.EndsWith("😀.vizstudio.json", name);
        Assert.DoesNotContain('\uFFFD', Encoding.UTF8.GetString(Encoding.UTF8.GetBytes(name)));
        Assert.Equal(200, FileNames.Safe("a." + new string('b', 300)).Length);
    }

    [Theory]
    [InlineData("a.png", 1, "a.png")]
    [InlineData("a.png", 2, "a (2).png")]
    [InlineData("a.vizstudio.json", 3, "a (3).vizstudio.json")]
    [InlineData("a", 2, "a (2)")]
    public void Numbers_come_before_the_extension(string name, int number, string expected) => Assert.Equal(expected, FileNames.Numbered(name, number));

    [Fact]
    public async Task Pieces_become_a_file_and_an_existing_name_is_kept()
    {
        _receiver.Start(new(1, "a.png", "image/png", 11));
        await Wait.Until(() => _inbox.All.Count == 1);
        Assert.EndsWith(".part", Assert.Single(Saved)); // not under its name yet
        _receiver.Piece(new(1, 0, Base64("hello ")));
        _receiver.Piece(new(1, 1, Base64("world")));
        _receiver.End(new(1));
        Assert.Equal(new Done(1, true, Where: @"Pictures\Studio"), await DoneAsync(1));
        Assert.Equal([new FileNext(1, 0), new FileNext(1, 1), new FileNext(1, 2)], _inbox.Of<FileNext>());
        Assert.Equal("hello world", File.ReadAllText(Path.Combine(_folder, "Studio", "a.png")));

        await SaveAsync(2, "a.png", "2");
        await SaveAsync(3, @"..\..\a.png", "3");
        Assert.Equal(["a (2).png", "a (3).png", "a.png"], Saved);
        Assert.True((await SaveAsync(4, "empty.json", "")).Ok);
    }

    [Theory]
    [InlineData("wrong order")]
    [InlineData("twice the same")]
    [InlineData("too much")]
    [InlineData("too little")]
    [InlineData("not base64")]
    [InlineData("a negative size")]
    public async Task Mistakes_leave_no_file(string mistake)
    {
        _receiver.Start(new(1, "a.png", "image/png", mistake == "a negative size" ? -1 : 6));
        switch (mistake)
        {
            case "wrong order": _receiver.Piece(new(1, 1, Base64("abc"))); break;
            case "twice the same":
                _receiver.Piece(new(1, 0, Base64("abc")));
                _receiver.Piece(new(1, 0, Base64("abc")));
                break;
            case "too much": _receiver.Piece(new(1, 0, Base64("1234567"))); break;
            case "too little": _receiver.Piece(new(1, 0, Base64("12345"))); break;
            case "not base64": _receiver.Piece(new(1, 0, "!")); break;
        }
        _receiver.End(new(1));
        Assert.Equal(Done.Failed(1, "write-failed"), await DoneAsync(1));
        _receiver.End(new(1));
        _receiver.Piece(new(1, 0, ""));
        _receiver.Cancel(new(1));
        Assert.Empty(Saved);
        Assert.Single(_inbox.Of<Done>());
        Assert.True((await SaveAsync(2, "b.png", "b")).Ok);
    }

    [Fact]
    public async Task Cancelling_removes_it()
    {
        _receiver.Start(new(1, "a.png", "image/png", 6));
        _receiver.Piece(new(1, 0, Base64("abc")));
        _receiver.Cancel(new(1));
        Assert.Equal(Done.Failed(1, "cancelled"), await DoneAsync(1));
        Assert.Empty(Saved);
    }

    [Fact]
    public async Task A_full_disk_is_told_before_anything_is_written()
    {
        _free = 5;
        Assert.Equal(Done.Failed(1, "no-space"), await SaveAsync(1, "a.png", "123456"));
        Assert.Empty(Saved);
        _free = 6;
        Assert.True((await SaveAsync(2, "a.png", "123456")).Ok);
    }

    [Fact]
    public void What_the_system_says_becomes_a_code()
    {
        Assert.Equal("no-space", FileProblem.CodeOf(new IOException("", unchecked((int)0x80070070))));
        Assert.Equal("no-space", FileProblem.CodeOf(new IOException("", 28)));
        Assert.Equal("denied", FileProblem.CodeOf(new UnauthorizedAccessException()));
        Assert.Equal("cancelled", FileProblem.CodeOf(new TaskCanceledException()));
        Assert.Equal("write-failed", FileProblem.CodeOf(new IOException()));
        Assert.Equal("write-failed", FileProblem.CodeOf(new NullReferenceException()));
    }

    [Fact]
    public async Task The_quick_way_answers_when_a_piece_is_written()
    {
        _receiver.Start(new(1, "a.mp4", "video/mp4", 6)); // the first piece may come before the file is open
        Assert.Equal("", await _receiver.PieceAsync(new(1, 0, Base64("abc"))));
        Assert.Equal("", await _receiver.PieceAsync(new(1, 1, Base64("def"))));
        _receiver.End(new(1));
        Assert.True((await DoneAsync(1)).Ok);
        Assert.Equal([new FileNext(1, 0)], _inbox.Of<FileNext>());
        Assert.Equal("abcdef", File.ReadAllText(Path.Combine(_folder, "Studio", "a.mp4")));
    }

    [Fact]
    public async Task The_quick_way_says_what_went_wrong_and_the_file_still_gets_its_answer()
    {
        _receiver.Start(new(1, "a.mp4", "video/mp4", 6));
        Assert.Equal("write-failed", await _receiver.PieceAsync(new(1, 5, Base64("abc"))));
        Assert.Equal(Done.Failed(1, "write-failed"), await DoneAsync(1));
        _receiver.Cancel(new(1)); // what the page sends then

        _free = 5;
        _receiver.Start(new(2, "a.mp4", "video/mp4", 6));
        Assert.Equal("no-space", await _receiver.PieceAsync(new(2, 0, Base64("abc"))));

        _free = long.MaxValue;
        _receiver.Start(new(3, "a.mp4", "video/mp4", 6));
        _receiver.Cancel(new(3));
        Assert.Equal("cancelled", await _receiver.PieceAsync(new(3, 0, Base64("abc"))));
        Assert.Equal("cancelled", await _receiver.PieceAsync(new(99, 0, ""))); // never begun

        _receiver.Start(new(4, "a.mp4", "video/mp4", 6));
        var reset = _receiver.ResetAsync();
        Assert.Equal("cancelled", await _receiver.PieceAsync(new(4, 0, Base64("abc"))));
        await reset;
        Assert.Empty(Saved);
        Assert.Equal(3, _inbox.Of<Done>().Count);
    }

    [Fact]
    public async Task Two_files_at_once_do_not_mix()
    {
        foreach (var id in new[] { 1, 2 }) _receiver.Start(new(id, $"{id}.png", "image/png", 200));
        for (var i = 0; i < 100; i++)
            foreach (var id in new[] { 1, 2 }) _receiver.Piece(new(id, i, Base64($"{id}{id}")));
        foreach (var id in new[] { 1, 2 }) _receiver.End(new(id));
        Assert.True((await DoneAsync(1)).Ok && (await DoneAsync(2)).Ok);
        foreach (var id in new[] { "1", "2" })
            Assert.Equal(new string(id[0], 200), File.ReadAllText(Path.Combine(_folder, "Studio", $"{id}.png")));
    }

    [Fact]
    public async Task A_new_page_removes_what_the_old_one_left_and_may_use_its_ids()
    {
        _receiver.Start(new(1, "old.png", "image/png", 6));
        _receiver.Piece(new(1, 0, Base64("abc")));
        var reset = _receiver.ResetAsync();
        var done = await SaveAsync(1, "new.png", "x");
        await reset;
        Assert.True(done.Ok);
        Assert.Equal(["new.png"], Saved);
        Assert.Single(_inbox.Of<Done>());
    }
}
