namespace BrainHarness.Tests;

/// <summary>
/// The test signal of the recordings: a port of web-client/src/studio/audio/analysis/testSignal.js, where its parts are
/// explained. Only + − × ÷ and whole-number steps, so every sample is the same as in JavaScript, to the last bit.
/// </summary>
internal static class TestSignal
{
    public const int Samples = 44100;

    private const double NoiseA = 0.054772255750516606;
    private const double FloorA = 0.00054772255750516611;
    private const double VoiceGain = 0.01765989581278378;
    private const double TwoTo32 = 4294967296;

    public static float[] Create()
    {
        var samples = new float[Samples];
        var seed = 0x5a17u;
        double Random() // mulberry32
        {
            seed += 0x6d2b79f5;
            var t = seed;
            t = (t ^ (t >> 15)) * (t | 1);
            t ^= t + (t ^ (t >> 7)) * (t | 61);
            return (t ^ (t >> 14)) / TwoTo32;
        }

        double phase = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0;
        for (var n = 2205; n < Samples; n++) // silence before
        {
            var v = (2 * Random() - 1) * FloorA;
            if (n < 8820)
            {
                v += (2 * Random() - 1) * NoiseA;
            }
            else if (n < 13230)
            {
                if ((n - 8820) % 441 == 0) v += 0.5;
            }
            else if (n < 17640)
            {
                v += (n - 13230) % 100 < 50 ? 0.25 : -0.25;
            }
            else if (n < 24255)
            {
                var frequency = 200 + 2800.0 * (n - 17640) / 6615;
                phase = (phase + Math.Floor(frequency * TwoTo32 / 44100 + 0.5)) % TwoTo32;
                var p = phase / TwoTo32;
                v += 0.3 * (p < 0.5 ? 4 * p - 1 : 3 - 4 * p);
            }
            else if (n >= 33075)
            {
                double x = (n - 33075) % 315 == 0 ? 1 : 0;
                var ya = x + 1.9759351410036821 * a1 + -0.98585343080270793 * a2;
                (a2, a1) = (a1, ya);
                var yb = x + 1.9568500764505368 * b1 + -0.98585343080270793 * b2;
                (b2, b1) = (b1, yb);
                v += VoiceGain * (ya + yb);
            }
            samples[n] = (float)v;
        }
        return samples;
    }
}
