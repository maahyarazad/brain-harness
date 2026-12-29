using System.Globalization;

namespace BrainHarness.Server.Mcp;

/// <summary>Numbers as JavaScript writes them (server-http.md § Numbers as text), so that <c>add</c> answers as before.</summary>
internal static class JsNumber
{
    public static string ToText(double value)
    {
        if (double.IsNaN(value)) return "NaN";
        if (double.IsInfinity(value)) return value > 0 ? "Infinity" : "-Infinity";
        if (value == 0) return "0"; // -0 too

        // C#'s shortest text that reads back the same: "-123.45" or "1.2345E+30"
        var text = value.ToString("R", CultureInfo.InvariantCulture).TrimStart('-').Split('E');
        var sign = value < 0 ? "-" : "";
        var digits = text[0].Replace(".", "").Trim('0');
        var exponent = Place(text[0]) + (text.Length > 1 ? int.Parse(text[1], CultureInfo.InvariantCulture) : 0);

        if (exponent is < -6 or >= 21)
        {
            var rest = digits.Length > 1 ? "." + digits[1..] : "";
            return $"{sign}{digits[0]}{rest}e{(exponent < 0 ? "-" : "+")}{Math.Abs(exponent)}";
        }
        if (exponent < 0) return $"{sign}0.{new string('0', -exponent - 1)}{digits}";
        return digits.Length <= exponent + 1
            ? sign + digits.PadRight(exponent + 1, '0')
            : $"{sign}{digits[..(exponent + 1)]}.{digits[(exponent + 1)..]}";
    }

    /// <summary>The power of ten of the first digit that is not 0: 2 for "123.4", -2 for "0.05".</summary>
    private static int Place(string text)
    {
        var point = text.IndexOf('.') is var p and >= 0 ? p : text.Length;
        var first = text.AsSpan().IndexOfAnyInRange('1', '9');
        return first < point ? point - first - 1 : point - first;
    }
}
