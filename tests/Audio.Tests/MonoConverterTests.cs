using System.Buffers.Binary;
using Xunit;

namespace BrainHarness.Audio.Tests;

public class MonoConverterTests
{
    private static byte[] Bytes(SampleFormat format, params double[] samples)
    {
        var width = MonoConverter.BytesPerSample(format);
        var bytes = new byte[samples.Length * width];
        Span<byte> four = stackalloc byte[4];
        for (var i = 0; i < samples.Length; i++)
        {
            if (format == SampleFormat.Float32) BinaryPrimitives.WriteSingleLittleEndian(four, (float)samples[i]);
            else BinaryPrimitives.WriteInt32LittleEndian(four, (int)(samples[i] * Math.Pow(2, width * 8 - 1)));
            four[..width].CopyTo(bytes.AsSpan(i * width));
        }
        return bytes;
    }

    private static float[] Convert(byte[] bytes, SampleFormat format, int channels)
    {
        var mono = new float[bytes.Length];
        return mono[..MonoConverter.Convert(bytes, format, channels, mono)];
    }

    public static TheoryData<SampleFormat> Formats => [.. Enum.GetValues<SampleFormat>()];

    [Theory, MemberData(nameof(Formats))]
    public void One_channel(SampleFormat format) =>
        Assert.Equal([0f, 0.5f, -0.5f, -0.25f], Convert(Bytes(format, 0, 0.5, -0.5, -0.25), format, 1));

    [Theory, MemberData(nameof(Formats))]
    public void Two_channels_are_averaged(SampleFormat format) =>
        Assert.Equal([0.5f, 0f], Convert(Bytes(format, 0.25, 0.75, 0.5, -0.5), format, 2));

    [Theory, MemberData(nameof(Formats))]
    public void Four_channels_are_averaged(SampleFormat format) =>
        Assert.Equal([0.25f], Convert(Bytes(format, 0.75, 0.25, 0.5, -0.5), format, 4));

    [Theory, MemberData(nameof(Formats))]
    public void An_incomplete_last_frame_is_ignored(SampleFormat format)
    {
        var bytes = Bytes(format, 0.5, 0.5, 0.25, 0.25);
        Assert.Equal([0.5f], Convert(bytes[..^1], format, 2));
        Assert.Empty(Convert(bytes[..1], format, 2));
        Assert.Empty(Convert([], format, 1));
    }

    [Fact]
    public void The_largest_and_smallest_values()
    {
        Assert.Equal([32767 / 32768f, -1f], Convert([0xff, 0x7f, 0x00, 0x80], SampleFormat.Int16, 1));
        Assert.Equal([8388607 / 8388608f, -1f, -1 / 8388608f], Convert([0xff, 0xff, 0x7f, 0x00, 0x00, 0x80, 0xff, 0xff, 0xff], SampleFormat.Int24, 1));
        Assert.Equal([1f, -1f], Convert([0xff, 0xff, 0xff, 0x7f, 0x00, 0x00, 0x00, 0x80], SampleFormat.Int32, 1));
        Assert.Equal([1f, -1f], Convert(Bytes(SampleFormat.Float32, 1, -1), SampleFormat.Float32, 1));
    }

    [Fact]
    public void Too_little_room_is_an_error() =>
        Assert.Throws<ArgumentException>(() => MonoConverter.Convert(new byte[8], SampleFormat.Int16, 1, new float[3]));
}
