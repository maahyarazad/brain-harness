#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <fftw3.h>

/* Usage: fft [window hop]
   Without them: 1024 and 512. The reference for the tests: the server and the apps do the same in C# (audio/). */
#define DEFAULT_N   1024
#define DEFAULT_HOP 512
#define MAX_N       65536

int main(int argc, char **argv) {
    int N = DEFAULT_N, HOP = DEFAULT_HOP;
    if (argc == 3) {
        N = atoi(argv[1]);
        HOP = atoi(argv[2]);
    }
    if ((argc != 1 && argc != 3) || N < 16 || N > MAX_N || N % 2 || HOP < 1 || HOP > N) {
        fprintf(stderr, "usage: fft [window hop]   (window: even, 16 to %d; hop: 1 to window)\n", MAX_N);
        return 2;
    }
    const int BINS = N / 2 + 1;

    float *in = fftwf_alloc_real(N);
    fftwf_complex *out = fftwf_alloc_complex(BINS);
    float *window = malloc(N * sizeof(float));
    float *mag = malloc(BINS * sizeof(float));
    float *frame = calloc(N, sizeof(float));

    if (!in || !out || !window || !mag || !frame) return 1;

    /* FFTW_ESTIMATE: plan at once. FFTW_MEASURE benchmarked algorithms first, which took 25 s per connection
       on the production instance (no input was read meanwhile); at these sizes the FFT takes microseconds either way. */
    fftwf_plan plan = fftwf_plan_dft_r2c_1d(N, in, out, FFTW_ESTIMATE);

    for (int i = 0; i < N; i++)
        window[i] = 0.5f * (1.0f - cosf(2.0f * M_PI * i / (N - 1)));

    while (1) {
        memmove(frame, frame + HOP, (N - HOP) * sizeof(float));
        if (fread(frame + (N - HOP), sizeof(float), HOP, stdin) != (size_t)HOP) break;

        for (int i = 0; i < N; i++) in[i] = frame[i] * window[i];
        fftwf_execute(plan);

        for (int i = 0; i < BINS; i++)
            mag[i] = sqrtf(out[i][0]*out[i][0] + out[i][1]*out[i][1]);

        fwrite(mag, sizeof(float), BINS, stdout);
        fflush(stdout);
    }

    fftwf_destroy_plan(plan);
    fftwf_free(in);
    fftwf_free(out);
    free(window);
    free(mag);
    free(frame);
    return 0;
}
