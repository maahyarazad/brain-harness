namespace BrainHarness.Server;

/// <summary>
/// Reads a .env file the way Node's --env-file does: NAME=value lines, # comments, an optional "export", and values in
/// single, double or back quotes, which may contain line breaks and #. Never changes the environment.
/// </summary>
internal static class DotEnv
{
    public static Dictionary<string, string> Read(string path) => File.Exists(path) ? Parse(File.ReadAllText(path)) : [];

    public static Dictionary<string, string> Parse(string text)
    {
        Dictionary<string, string> values = [];
        var rest = text.Replace("\r\n", "\n").AsSpan().Trim();
        while (rest.Length > 0)
        {
            if (rest[0] is '\n' or '#')
            {
                rest = AfterLine(rest);
                continue;
            }
            var equals = rest.IndexOf('=');
            var lineEnd = rest.IndexOf('\n');
            if (equals < 0) break;
            if (lineEnd >= 0 && lineEnd < equals) // a line without "="
            {
                rest = AfterLine(rest).TrimStart();
                continue;
            }
            var name = rest[..equals].Trim();
            if (name.StartsWith("export ")) name = name[7..].Trim();
            rest = rest[(equals + 1)..];
            if (name.IsEmpty)
            {
                rest = AfterLine(rest).TrimStart();
                continue;
            }
            rest = rest.TrimStart(" \t");

            string value;
            if (rest.Length > 0 && rest[0] is '"' or '\'' or '`' && rest[1..].IndexOf(rest[0]) is var close and >= 0)
            {
                value = rest.Slice(1, close).ToString();
                if (rest[0] == '"') value = value.Replace("\\n", "\n");
                rest = rest[(close + 2)..];
            }
            else
            {
                var line = rest.IndexOf('\n') is var end and >= 0 ? rest[..end] : rest;
                if (line.IndexOf('#') is var comment and >= 0) line = line[..comment];
                value = line.Trim().ToString();
            }
            values[name.ToString()] = value;
            rest = AfterLine(rest).TrimStart();
        }
        return values;
    }

    private static ReadOnlySpan<char> AfterLine(ReadOnlySpan<char> text) => text.IndexOf('\n') is var end and >= 0 ? text[(end + 1)..] : [];
}
