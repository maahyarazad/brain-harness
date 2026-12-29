# Quickstart: checking Kaleidoscope and Random

Needs Node 22.19 or newer, and `npx playwright install chromium` for the GPU tests.

```bash
cd web-client
npx vitest run src/__tests__/studio/kaleidoscope src/__tests__/studio/random
npx vitest run --config vitest.gpu.config.js src/__tests__/gpu/kaleidoscope.gpu.test.js
npm test && npm run build
npm run dev      # then open /studio
```

By hand:

1. The Sync Audio Visual section shows five cards.
2. **Kaleidoscope** plays, with no Settings panel. Compare it with `kaleidoscope_sample.mp4`.
3. **Kaleidoscope custom** starts as the same picture; each setting and preset changes it.
4. With the server running (`/fft`), press Microphone and speak: the picture answers each syllable clearly, soft speech included, and eases back.
5. **Random** names what is showing. Leave it for 5 minutes, in full screen with the microphone on: it fades into another, and both carry on.
6. Repeat 2 to 5 in Safari on an iPhone.
