using System.Buffers;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using BrainHarness.Audio;

namespace BrainHarness.Server.Fft;

/// <summary>
/// One connection on /fft (specs/008-csharp-maui/contracts/server-fft.md):
/// <code>
///   client ── sound ──▶ receiving loop ──▶ [ffmpeg] ──▶ SpectrumFramer (FFTW) ──▶ SendQueue ──▶ sending loop ──▶ client
/// </code>
/// Whatever ends a connection asks the queue to close it, and the sending loop sends the code. A pending receive is never
/// cancelled: in .NET that breaks the connection without a close code, and the page would show an error.
/// </summary>
internal sealed class FftSession(
    WebSocket socket,
    MediaSettings media,
    Func<int, ISpectrumAnalyzer> createAnalyzer,
    Func<IAudioDecoder>? createDecoder,
    ILogger logger)
{
    /// <summary>For the client to answer a close, and before that for a slow client to take what waits.</summary>
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(1);
    private const WebSocketCloseStatus Stopped = WebSocketCloseStatus.InternalServerError;

    private readonly SendQueue _queue = new(media.Limits.MaxBufferedBytes);
    private readonly TaskCompletionSource _closing = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>Returns when everything of this connection has ended.</summary>
    public async Task RunAsync(CancellationToken serverStopping)
    {
        _queue.Text(FftMessages.Config(media, createDecoder is null ? "pcm" : "encoded")); // before any spectrum
        var sending = SendLoop();

        SpectrumFramer? framer = null;
        IAudioDecoder? decoder = null;
        Task decoding = Task.CompletedTask;
        try
        {
            framer = new SpectrumFramer(createAnalyzer(media.Fft.Size), media.Fft.Hop);
            decoder = createDecoder?.Invoke();
            if (decoder is not null) decoding = DecodeLoop(decoder, framer);
        }
        catch (Exception e)
        {
            Fail(e, "The sound analysis could not be started");
        }

        try
        {
            await using var idle = new Timer(_ => Close(WebSocketCloseStatus.NormalClosure, "idle"), null, media.Limits.IdleTimeoutMs, Timeout.Infinite);
            await using var stopping = serverStopping.Register(() => Close(WebSocketCloseStatus.EndpointUnavailable, "server shutting down"));
            var receiving = ReceiveLoop(framer, decoder, idle);

            await _closing.Task;
            await Task.WhenAny(sending, Task.Delay(Patience, CancellationToken.None)); // a client that takes nothing is not waited for
            await Task.WhenAny(receiving, Task.Delay(Patience, CancellationToken.None));
            socket.Abort(); // does nothing after a complete close
            await Task.WhenAll(sending, receiving);
        }
        finally
        {
            if (decoder is not null) await decoder.DisposeAsync();
            await decoding;
            framer?.Dispose();
        }
    }

    private void Close(WebSocketCloseStatus code, string reason, bool discard = false)
    {
        _queue.Close(code, reason, discard);
        _closing.TrySetResult();
    }

    private void Fail(Exception? error, string what)
    {
        if (!_queue.IsOpen) return;
        logger.LogError(error, "{What}", what);
        Close(Stopped, "analysis stopped");
    }

    private async Task SendLoop()
    {
        try
        {
            while (true)
            {
                var next = await _queue.NextAsync();
                if (next.IsClose)
                {
                    await socket.CloseOutputAsync(next.Code, next.Reason, CancellationToken.None);
                    return;
                }
                await socket.SendAsync(next.Bytes, next.Type, endOfMessage: true, CancellationToken.None);
                _queue.Sent(next);
            }
        }
        catch (Exception e) when (IsGone(e))
        {
            Close(Stopped, "", discard: true); // the client is gone
        }
    }

    private async Task ReceiveLoop(SpectrumFramer? framer, IAudioDecoder? decoder, Timer idle)
    {
        var buffer = ArrayPool<byte>.Shared.Rent(media.Limits.MaxMessageBytes);
        SpectrumHandler onSpectrum = (_, magnitudes) => _queue.Spectrum(magnitudes);
        try
        {
            var length = 0;
            while (true)
            {
                var room = buffer.AsMemory(length, media.Limits.MaxMessageBytes - length);
                // With a full buffer, one more byte tells a message that just fits from one that is too long
                var part = await socket.ReceiveAsync(room.Length > 0 ? room : new byte[1], CancellationToken.None);
                if (part.MessageType == WebSocketMessageType.Close)
                {
                    Close(WebSocketCloseStatus.NormalClosure, "", discard: true);
                    return;
                }
                if (!_queue.IsOpen) // closing: only the client's answer still matters
                {
                    length = 0;
                    continue;
                }
                if (part.Count > room.Length)
                {
                    Close(WebSocketCloseStatus.MessageTooBig, "");
                    continue;
                }
                length += part.Count;
                if (!part.EndOfMessage) continue;

                var message = buffer.AsMemory(0, length);
                length = 0;
                if (part.MessageType != WebSocketMessageType.Binary) continue; // text is reserved, and is no sign of sound
                idle.Change(media.Limits.IdleTimeoutMs, Timeout.Infinite);
                Take(message.Span, framer!, decoder, onSpectrum);
            }
        }
        catch (Exception e) when (IsGone(e))
        {
            Close(Stopped, "", discard: true); // vanished without a goodbye
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    private void Take(ReadOnlySpan<byte> sound, SpectrumFramer framer, IAudioDecoder? decoder, SpectrumHandler onSpectrum)
    {
        if (decoder is not null)
        {
            if (!decoder.TryWrite(sound)) _queue.Text(FftMessages.InputDropped(sound.Length));
            return;
        }
        if (sound.Length % sizeof(float) != 0)
        {
            Close(WebSocketCloseStatus.InvalidPayloadData, "pcm length");
            return;
        }
        try
        {
            framer.Push(MemoryMarshal.Cast<byte, float>(sound), onSpectrum);
        }
        catch (Exception e)
        {
            Fail(e, "The sound analysis failed");
        }
    }

    private async Task DecodeLoop(IAudioDecoder decoder, SpectrumFramer framer)
    {
        SpectrumHandler onSpectrum = (_, magnitudes) => _queue.Spectrum(magnitudes);
        try
        {
            await decoder.ReadAsync(samples => framer.Push(samples, onSpectrum));
            Fail(null, "ffmpeg ended while a client was connected");
        }
        catch (Exception e)
        {
            Fail(e, "The sound analysis failed");
        }
    }

    private static bool IsGone(Exception e) => e is WebSocketException or IOException or ObjectDisposedException or InvalidOperationException or OperationCanceledException;
}
