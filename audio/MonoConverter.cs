using System.Buffers.Binary;

namespace BrainHarness.Audio;

/// <summary>How a microphone writes one sample, little-endian.</summary>
public enum SampleFormat
{
    Float32,
    Int16,
    Int24,
    Int32,
}

/// <summary>A microphone's bytes to one channel of floats.</summary>
public static class MonoConverter
{
    public static int BytesPerSample(SampleFormat format) => format switch
    {
        SampleFormat.Int16 => 2,
        SampleFormat.Int24 => 3,
        SampleFormat.Float32 or SampleFormat.Int32 => 4,
        _ => throw new ArgumentOutOfRangeException(nameof(format), format, null),
    };

    /// <summary>Several channels are averaged, as browsers do. An incomplete last frame is ignored.</summary>
    /// <returns>The number of samples written to <paramref name="mono"/>.</returns>
    public static int Convert(ReadOnlySpan<byte> bytes, SampleFormat format, int channels, Span<float> mono)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(channels, 1);
        var width = BytesPerSample(format);
        var frames = bytes.Length / (width * channels);
        if (mono.Length < frames) throw new ArgumentException($"There is room for {mono.Length} of {frames} samples.", nameof(mono));
        for (var i = 0; i < frames; i++)
        {
            var sum = 0.0;
            for (var c = 0; c < channels; c++)
            {
                sum += Read(bytes, format);
                bytes = bytes[width..];
            }
            mono[i] = (float)(sum / channels);
        }
        return frames;
    }

    private static double Read(ReadOnlySpan<byte> bytes, SampleFormat format) => format switch
    {
        SampleFormat.Float32 => BinaryPrimitives.ReadSingleLittleEndian(bytes),
        SampleFormat.Int16 => BinaryPrimitives.ReadInt16LittleEndian(bytes) / 32768.0,
        SampleFormat.Int24 => (bytes[0] | bytes[1] << 8 | (sbyte)bytes[2] << 16) / 8388608.0,
        _ => BinaryPrimitives.ReadInt32LittleEndian(bytes) / 2147483648.0,
    };
}
