using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading.Channels;
using BrainHarness.Audio;

namespace BrainHarness.Server.Fft;

/// <summary>ffmpeg as a separate program: any sound format in, raw samples out. Ends with its connection.</summary>
internal sealed class FfmpegDecoder : IAudioDecoder
{
    private readonly Process _process;
    private readonly Channel<byte[]> _input = Channel.CreateUnbounded<byte[]>(new() { SingleReader = true });
    private readonly Task _writing;
    private readonly int _maxWaiting;
    private int _waiting;

    public FfmpegDecoder(MediaSettings media)
    {
        _maxWaiting = media.Limits.MaxMessageBytes;
        _process = Process.Start(new ProcessStartInfo(media.Ffmpeg.Program, Arguments(media))
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true, // its messages go to our own error output, and so into the log
            UseShellExecute = false,
        })!;
        _writing = WriteLoop();
    }

    public int ProcessId => _process.Id;

    internal static IReadOnlyList<string> Arguments(MediaSettings media) =>
    [
        "-loglevel", media.Ffmpeg.LogLevel,
        .. media.Ffmpeg.InputFlags,
        "-i", "pipe:0",
        "-f", media.Input.SampleFormat,
        "-ac", media.Input.Channels.ToString(CultureInfo.InvariantCulture),
        "-ar", media.Input.SampleRate.ToString(CultureInfo.InvariantCulture),
        .. media.Ffmpeg.OutputFlags,
        "pipe:1",
    ];

    public bool TryWrite(ReadOnlySpan<byte> bytes)
    {
        if (Volatile.Read(ref _waiting) > _maxWaiting) return false;
        Interlocked.Add(ref _waiting, bytes.Length);
        _input.Writer.TryWrite(bytes.ToArray());
        return true;
    }

    public async Task ReadAsync(SamplesHandler onSamples)
    {
        var output = _process.StandardOutput.BaseStream;
        var buffer = new byte[16384];
        var length = 0;
        while (await output.ReadAsync(buffer.AsMemory(length)) is var read and > 0)
        {
            length += read;
            var whole = length - length % sizeof(float);
            onSamples(MemoryMarshal.Cast<byte, float>(buffer.AsSpan(0, whole)));
            buffer.AsSpan(whole, length - whole).CopyTo(buffer); // a sample cut in two
            length -= whole;
        }
    }

    public async ValueTask DisposeAsync()
    {
        _input.Writer.TryComplete();
        try
        {
            _process.Kill(entireProcessTree: true);
        }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            // Already ended
        }
        await _writing;
        await _process.WaitForExitAsync();
        _process.Dispose();
    }

    private async Task WriteLoop()
    {
        try
        {
            await using var input = _process.StandardInput.BaseStream;
            await foreach (var bytes in _input.Reader.ReadAllAsync())
            {
                await input.WriteAsync(bytes);
                await input.FlushAsync();
                Interlocked.Add(ref _waiting, -bytes.Length);
            }
        }
        catch (IOException)
        {
            // ffmpeg ended; the reading side notices
        }
    }
}
