#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <fftw3.h>

#define N   1024
#define HOP 512
#define BINS (N/2 + 1)

int main(void) {
    float *in = fftwf_alloc_real(N);
    fftwf_complex *out = fftwf_alloc_complex(BINS);
    float *window = malloc(N * sizeof(float));
    float *mag = malloc(BINS * sizeof(float));
    float frame[N] = {0};

    /* FFTW_ESTIMATE: plan at once. FFTW_MEASURE benchmarked algorithms first, which took 25 s per connection
       on the production instance (no input was read meanwhile); at N = 1024 the FFT takes microseconds either way. */
    fftwf_plan plan = fftwf_plan_dft_r2c_1d(N, in, out, FFTW_ESTIMATE);

    for (int i = 0; i < N; i++)
        window[i] = 0.5f * (1.0f - cosf(2.0f * M_PI * i / (N - 1)));

    while (1) {
        memmove(frame, frame + HOP, (N - HOP) * sizeof(float));
        if (fread(frame + (N - HOP), sizeof(float), HOP, stdin) != HOP) break;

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
    return 0;
}
