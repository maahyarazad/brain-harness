using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text.RegularExpressions;
using NodaTime;
using NodaTime.TimeZones;

namespace BrainHarness.Server.Mcp;

/// <summary>
/// Times as JavaScript's Intl.DateTimeFormat writes them in English (server-http.md § Times as text):
/// "Tuesday, December 29, 2026 at 5:17:20 PM UTC".
/// </summary>
internal static partial class JsTime
{
    private static readonly Dictionary<string, string> Ids =
        TzdbDateTimeZoneSource.Default.GetIds().Where(id => id != "Factory").ToDictionary(id => id, StringComparer.OrdinalIgnoreCase);

    /// <returns>False for a zone that does not exist.</returns>
    public static bool TryFormat(Instant instant, string zone, [NotNullWhen(true)] out string? text)
    {
        text = null;
        if (Find(zone) is not { } found) return false;
        var interval = found.GetZoneInterval(instant);
        var local = instant.InZone(found).LocalDateTime.ToDateTimeUnspecified();
        var hours = interval.WallOffset.Seconds / 3600.0;
        // From the offset, not from NodaTime's idea of summer time: Vancouver, for one, stays on "PDT" all year now
        var name = !Names.TryGetValue(zone, out var names) ? OffsetName(interval.WallOffset, zone)
            : hours == names.Hours ? names.Standard
            : hours == names.Hours + 1 ? names.Summer
            : OffsetName(interval.WallOffset, zone);
        text = $"{local.ToString("dddd, MMMM d, yyyy 'at' h:mm:ss tt", CultureInfo.InvariantCulture)} {name}";
        return true;
    }

    private static DateTimeZone? Find(string zone)
    {
        if (Ids.TryGetValue(zone, out var id)) return DateTimeZoneProviders.Tzdb.GetZoneOrNull(id);
        if (FixedOffset().Match(zone) is not { Success: true } match) return null;
        var seconds = 3600 * int.Parse(match.Groups[2].ValueSpan, CultureInfo.InvariantCulture)
            + (match.Groups[3].Success ? 60 * int.Parse(match.Groups[3].ValueSpan, CultureInfo.InvariantCulture) : 0);
        // NodaTime ends at 18 hours; no place on Earth is that far
        return seconds > 18 * 3600 ? null : DateTimeZone.ForOffset(Offset.FromSeconds(match.Groups[1].Value == "-" ? -seconds : seconds));
    }

    /// <summary>+04, +0400 or +04:00.</summary>
    [GeneratedRegex("^([+-])([01][0-9]|2[0-3])(?::?([0-5][0-9]))?$", RegexOptions.CultureInvariant)]
    private static partial Regex FixedOffset();

    /// <summary>"GMT", "GMT+4", "GMT+5:30".</summary>
    private static string OffsetName(Offset offset, string zone)
    {
        if (offset == Offset.Zero) return ZeroWithPlus.Contains(zone) ? "GMT+0" : "GMT";
        var minutes = Math.Abs(offset.Seconds) / 60;
        return $"GMT{(offset.Seconds < 0 ? '-' : '+')}{minutes / 60}{(minutes % 60 == 0 ? "" : $":{minutes % 60:00}")}";
    }

    /// <summary>Where JavaScript writes "GMT+0" instead of "GMT". From the same recording.</summary>
    private static readonly HashSet<string> ZeroWithPlus = new(StringComparer.OrdinalIgnoreCase)
    {
        "Africa/Casablanca", "Africa/El_Aaiun", "Atlantic/Azores", "Atlantic/Canary", "Atlantic/Faeroe", "Atlantic/Faroe",
        "Atlantic/Madeira", "Europe/Lisbon", "Portugal", "WET",
    };

    /// <summary>
    /// The zones whose short name JavaScript knows in American English, in winter and in summer. Taken from the recording
    /// (tests/Server.Tests/Recorded/zones.json), which the tests compare with every zone.
    /// </summary>
    private static readonly Dictionary<string, (int Hours, string Standard, string Summer)> Names = new (int Hours, string Standard, string Summer, string Zones)[]
    {
        (-10, "HAST", "HADT", """
            America/Adak US/Aleutian
            """),
        (-9, "AKST", "AKDT", """
            America/Anchorage America/Juneau America/Metlakatla America/Nome America/Sitka America/Yakutat US/Alaska
            """),
        (-4, "AST", "ADT", """
            America/Anguilla America/Antigua America/Aruba America/Barbados America/Blanc-Sablon America/Curacao
            America/Dominica America/Glace_Bay America/Goose_Bay America/Grenada America/Guadeloupe America/Halifax
            America/Kralendijk America/Lower_Princes America/Marigot America/Martinique America/Moncton
            America/Montserrat America/Port_of_Spain America/Puerto_Rico America/Santo_Domingo America/St_Barthelemy
            America/St_Kitts America/St_Lucia America/St_Thomas America/St_Vincent America/Thule America/Tortola
            Atlantic/Bermuda Canada/Atlantic
            """),
        (-6, "CST", "CDT", """
            America/Bahia_Banderas America/Belize America/Chicago America/Chihuahua America/Costa_Rica
            America/El_Salvador America/Guatemala America/Indiana/Knox America/Indiana/Tell_City America/Managua
            America/Matamoros America/Menominee America/Merida America/Mexico_City America/Monterrey
            America/North_Dakota/Beulah America/North_Dakota/Center America/North_Dakota/New_Salem America/Ojinaga
            America/Rankin_Inlet America/Regina America/Resolute America/Swift_Current America/Tegucigalpa
            America/Winnipeg Canada/Central Canada/Saskatchewan Mexico/General US/Central US/Indiana-Starke
            """),
        (-7, "MST", "MDT", """
            America/Boise America/Cambridge_Bay America/Ciudad_Juarez America/Creston America/Dawson_Creek
            America/Denver America/Edmonton America/Fort_Nelson America/Inuvik America/Phoenix Canada/Mountain MST
            Navajo US/Arizona US/Mountain
            """),
        (-5, "EST", "EDT", """
            America/Cancun America/Cayman America/Coral_Harbour America/Detroit America/Grand_Turk
            America/Indiana/Marengo America/Indiana/Petersburg America/Indiana/Vevay America/Indiana/Vincennes
            America/Indiana/Winamac America/Indianapolis America/Iqaluit America/Jamaica America/Kentucky/Monticello
            America/Louisville America/Nassau America/New_York America/Panama America/Port-au-Prince America/Toronto
            Canada/Eastern EST Jamaica US/East-Indiana US/Eastern US/Michigan
            """),
        (-8, "PST", "PDT", """
            America/Los_Angeles America/Tijuana America/Vancouver Canada/Pacific Mexico/BajaNorte US/Pacific
            """),
        (0, "UTC", "UTC", """
            Etc/GMT Etc/UCT Etc/UTC Etc/Universal Etc/Zulu GMT GMT+0 GMT-0 GMT0 UCT UTC Universal Zulu
            """),
        (-10, "HST", "HST", """
            HST Pacific/Honolulu US/Hawaii
            """),
    }
    .SelectMany(row => row.Zones.Split((char[])[' ', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries).Select(zone => (zone, row.Hours, row.Standard, row.Summer)))
    .ToDictionary(row => row.zone, row => (row.Hours, row.Standard, row.Summer), StringComparer.OrdinalIgnoreCase);
}
