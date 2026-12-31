namespace BrainHarness.Tests;

internal static class Tone
{
    public static float[] Sine(double hertz, double seconds, int sampleRate = 22050, double amplitude = 1)
    {
        var samples = new float[(int)Math.Round(seconds * sampleRate)];
        for (var i = 0; i < samples.Length; i++) samples[i] = (float)(amplitude * Math.Sin(2 * Math.PI * hertz * i / sampleRate));
        return samples;
    }

    /// <summary>The place of the highest value.</summary>
    public static int Peak(ReadOnlySpan<float> spectrum)
    {
        var best = 0;
        for (var i = 1; i < spectrum.Length; i++)
            if (spectrum[i] > spectrum[best]) best = i;
        return best;
    }
}
