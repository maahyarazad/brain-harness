using Android.Content.PM;
using Android.Media;
using Android.OS;
using BrainHarness.App.Listening;
using AndroidApplication = Android.App.Application;
using AudioSource = Android.Media.AudioSource;
using Encoding = Android.Media.Encoding;
using Process = Android.OS.Process;

namespace BrainHarness.App;

/// <summary>
/// The phone's microphone (research R19). The source "voice recognition" comes without noise reduction and automatic gain,
/// like the website's microphone settings, and loud enough for a normal voice.
/// </summary>
/// <param name="rate">Hz, from server/media.config.jsonc.</param>
internal sealed class AudioRecordMicrophone(int rate) : IMicrophone
{
    private Recording? _recording;

    public async Task StartAsync(IMicrophoneListener listener, CancellationToken cancel)
    {
        if (AndroidApplication.Context.PackageManager?.HasSystemFeature(PackageManager.FeatureMicrophone) == false)
            throw new MicrophoneException(MicrophoneProblem.Missing);
        // Asks only the first time. After two refusals Android answers by itself, and the page says where to allow it
        var permission = await MainThread.InvokeOnMainThreadAsync(Permissions.RequestAsync<Permissions.Microphone>);
        cancel.ThrowIfCancellationRequested();
        if (permission != PermissionStatus.Granted) throw new MicrophoneException(MicrophoneProblem.Denied);
        _recording = await Task.Run(() => new Recording(rate, listener), CancellationToken.None);
    }

    public async Task StopAsync()
    {
        var recording = _recording;
        _recording = null;
        if (recording is not null) await Task.Run(recording.Close);
    }

    private sealed class Recording
    {
        private readonly int _rate;
        private readonly IMicrophoneListener _listener;
        private readonly AudioRecord _record;
        private readonly AudioTimestamp _timestamp = new();
        private readonly Thread _thread;
        private volatile bool _closing;

        public Recording(int rate, IMicrophoneListener listener)
        {
            _rate = rate;
            _listener = listener;
            _record = Open(rate);
            _thread = new Thread(Run) { Name = "microphone", IsBackground = true };
            _thread.Start();
        }

        /// <summary>Afterwards nothing arrives, and Android shows no microphone sign.</summary>
        public void Close()
        {
            _closing = true;
            try
            {
                _record.Stop(); // ends a waiting Read
            }
            catch (Java.Lang.IllegalStateException)
            {
                // It had stopped by itself
            }
            _thread.Join();
            _record.Release();
            _record.Dispose();
            _timestamp.Dispose();
        }

        private static AudioRecord Open(int rate)
        {
            AudioRecord? record = null;
            try
            {
                var smallest = AudioRecord.GetMinBufferSize(rate, ChannelIn.Mono, Encoding.PcmFloat);
                var tenth = rate / 10 * sizeof(float); // room for a pause of the thread
                record = new AudioRecord(AudioSource.VoiceRecognition, rate, ChannelIn.Mono, Encoding.PcmFloat, Math.Max(smallest, tenth));
                if (record.State == State.Initialized)
                {
                    record.StartRecording();
                    if (record.RecordingState == RecordState.Recording) return record;
                }
            }
            catch (Java.Lang.Exception)
            {
                // Android does not say why
            }
            record?.Release();
            record?.Dispose();
            throw new MicrophoneException(MicrophoneProblem.Busy);
        }

        private void Run()
        {
            try
            {
                Process.SetThreadPriority(Android.OS.ThreadPriority.UrgentAudio);
                var block = new float[_rate / 100];
                long total = 0;
                while (!_closing)
                {
                    var read = _record.Read(block, 0, block.Length, (int)AudioRecordReadOptions.Blocking);
                    if (_closing) return;
                    if (read < 0) break;
                    if (read == 0)
                    {
                        Thread.Sleep(5);
                        continue;
                    }
                    total += read;
                    _listener.OnSamples(block.AsSpan(0, read), _rate, CapturedAt(total));
                }
            }
            catch (Exception)
            {
                // An exception on this thread would end the app
            }
            if (!_closing) _listener.OnFailed(MicrophoneProblem.Lost);
        }

        /// <summary>When the last of so many samples was captured, in milliseconds since 1970.</summary>
        private double CapturedAt(long total)
        {
            var now = (DateTime.UtcNow - DateTime.UnixEpoch).TotalMilliseconds;
            if (_record.GetTimestamp(_timestamp, AudioTimebase.Monotonic) != (int)TrackStatus.Success) return now;
            var age = (Java.Lang.JavaSystem.NanoTime() - _timestamp.NanoTime) / 1e6 - (total - _timestamp.FramePosition) * 1000.0 / _rate;
            return age is >= 0 and < 2000 ? now - age : now; // some phones give nonsense
        }
    }
}
