using System.Buffers;
using System.Globalization;
using System.Text;

namespace BrainHarness.App.Files;

/// <summary>Names that every system accepts, and that cannot leave their folder.</summary>
public static class FileNames
{
    /// <summary>In UTF-8. The systems allow 255; the rest is for " (2)" and the temporary name.</summary>
    private const int MaxBytes = 200;
    private const string Settings = ".vizstudio.json";
    private static readonly SearchValues<char> Forbidden = SearchValues.Create("<>:\"|?*");
    private static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase)
    {
        "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "COM¹", "COM²", "COM³",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9", "LPT¹", "LPT²", "LPT³",
    };

    /// <summary>The last part of <paramref name="name"/>, with everything replaced that Windows or Android refuse.</summary>
    public static string Safe(string name)
    {
        var last = name[(name.LastIndexOfAny(['/', '\\']) + 1)..];
        var clean = new StringBuilder();
        foreach (var rune in last.EnumerateRunes())
        {
            var bad = Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format
                || rune == Rune.ReplacementChar || (rune.IsBmp && Forbidden.Contains((char)rune.Value));
            clean.Append(bad ? "_" : rune.ToString());
        }
        var safe = clean.ToString().Trim().TrimEnd('.', ' ');
        if (safe.Length == 0) return "file";
        if (Reserved.Contains(safe.Split('.')[0].TrimEnd())) safe = "_" + safe;
        return Shorten(safe);
    }

    /// <summary>The name itself, then "name (2).png", "name (3).png" and so on.</summary>
    public static string Numbered(string name, int number)
    {
        if (number == 1) return name;
        var (stem, extension) = Split(name);
        return $"{stem} ({number}){extension}";
    }

    private static (string Stem, string Extension) Split(string name)
    {
        var extension = name.EndsWith(Settings, StringComparison.OrdinalIgnoreCase) ? name[^Settings.Length..] : Path.GetExtension(name);
        return (name[..^extension.Length], extension);
    }

    private static string Shorten(string name)
    {
        if (Encoding.UTF8.GetByteCount(name) <= MaxBytes) return name;
        var (stem, extension) = Split(name);
        if (Encoding.UTF8.GetByteCount(extension) > 20) (stem, extension) = (name, ""); // not an extension
        var left = MaxBytes - Encoding.UTF8.GetByteCount(extension);
        var end = 0;
        foreach (var rune in stem.EnumerateRunes())
        {
            left -= rune.Utf8SequenceLength;
            if (left < 0) break;
            end += rune.Utf16SequenceLength;
        }
        return stem[..end].TrimEnd('.', ' ') + extension;
    }
}
