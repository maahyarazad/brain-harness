using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using BrainHarness.Tests;
using Xunit;

namespace BrainHarness.Audio.Tests;

public class TestSignalTests
{
    [Fact]
    public void The_signal_is_the_one_of_the_recordings()
    {
        using var sidecar = JsonDocument.Parse(File.ReadAllText(Repository.File("tests/Server.Tests/Recorded/fft-512.json")));
        var hash = Convert.ToHexStringLower(SHA256.HashData(MemoryMarshal.AsBytes<float>(TestSignal.Create())));
        Assert.Equal(sidecar.RootElement.GetProperty("signalSha256").GetString(), hash);
    }
}
