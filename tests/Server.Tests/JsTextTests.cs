using System.Text.Json;
using BrainHarness.Server.Mcp;
using BrainHarness.Tests;
using NodaTime.Text;
using Xunit;

namespace BrainHarness.Server.Tests;

/// <summary>Numbers and times as JavaScript writes them, compared with what Node wrote.</summary>
public class JsTextTests
{
    [Fact]
    public void Every_recorded_number()
    {
        using var file = JsonDocument.Parse(File.ReadAllText(Repository.File("tests/Server.Tests/Recorded/numbers.json")));
        var rows = file.RootElement.EnumerateArray().ToList();
        Assert.True(rows.Count > 200);
        Assert.All(rows, row => Assert.Equal(row[2].GetString(), JsNumber.ToText(row[0].GetDouble() + row[1].GetDouble())));
    }

    [Theory]
    [InlineData(-0.0, "0")]
    [InlineData(1e21, "1e+21")]
    [InlineData(999999999999999900000.0, "999999999999999900000")]
    [InlineData(123456789012345680000.0, "123456789012345680000")]
    [InlineData(0.000001, "0.000001")]
    [InlineData(1e-7, "1e-7")]
    [InlineData(-1.5e-9, "-1.5e-9")]
    [InlineData(double.MaxValue, "1.7976931348623157e+308")]
    [InlineData(5e-324, "5e-324")]
    [InlineData(-120.05, "-120.05")]
    [InlineData(double.PositiveInfinity, "Infinity")]
    [InlineData(double.NaN, "NaN")]
    public void Numbers_at_the_edges(double value, string text) => Assert.Equal(text, JsNumber.ToText(value));

    [Fact]
    public void Every_recorded_zone_at_every_recorded_moment()
    {
        using var file = JsonDocument.Parse(File.ReadAllText(Repository.File("tests/Server.Tests/Recorded/zones.json")));
        var instants = file.RootElement.GetProperty("instants").EnumerateArray().Select(i => InstantPattern.General.Parse(i.GetString()!).Value).ToList();
        List<string> wrong = [];
        var zones = file.RootElement.GetProperty("zones").EnumerateObject().ToList();
        Assert.True(zones.Count > 500);
        foreach (var zone in zones)
        {
            // Cuba changed its rules after Node's data (2026e); NodaTime's (2026f) knows about it. "Time zone data" in § Accepted differences
            if (zone.Name is "America/Havana" or "Cuba") continue;
            foreach (var (instant, expected) in instants.Zip(zone.Value.EnumerateArray()))
            {
                var text = JsTime.TryFormat(instant, zone.Name, out var t) ? t : "(invalid)";
                if (text != expected.GetString()) wrong.Add($"{zone.Name}: {text} instead of {expected}");
            }
        }
        Assert.True(wrong.Count == 0, $"time zone data {NodaTime.TimeZones.TzdbDateTimeZoneSource.Default.TzdbVersion}\n{string.Join('\n', wrong)}");
    }

    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData("Mars/Base")]
    [InlineData("Arab Standard Time")]
    [InlineData("GMT+4")]
    [InlineData("Etc/GMT+15")]
    [InlineData("Factory")]
    [InlineData("+4")]
    [InlineData("+04:60")]
    [InlineData("+24:00")]
    public void Zones_that_do_not_exist(string zone) => Assert.False(JsTime.TryFormat(InstantPattern.General.Parse("2026-12-29T17:17:20Z").Value, zone, out _));

    [Theory] // as Node 22 does
    [InlineData("+04:00", "Tuesday, December 29, 2026 at 9:17:20 PM GMT+4")]
    [InlineData("+0530", "Tuesday, December 29, 2026 at 10:47:20 PM GMT+5:30")]
    [InlineData("-03", "Tuesday, December 29, 2026 at 2:17:20 PM GMT-3")]
    [InlineData("+00:00", "Tuesday, December 29, 2026 at 5:17:20 PM GMT")]
    public void Fixed_offsets(string zone, string text)
    {
        Assert.True(JsTime.TryFormat(InstantPattern.General.Parse("2026-12-29T17:17:20Z").Value, zone, out var actual));
        Assert.Equal(text, actual);
    }
}
