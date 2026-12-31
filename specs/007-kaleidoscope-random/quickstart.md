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

*(Since 2026-12-31 there is one Kaleidoscope, with settings, and it follows sounds and music: [specs/009](../009-sound-kaleidoscope-downloads/quickstart.md).)*

1. The Sync Audio Visual section shows four cards.
2. **Kaleidoscope** plays. Compare it with `kaleidoscope_sample.mp4`.
3. Each of its settings and presets changes the picture. Reset to defaults brings the first one back.
4. With the server running (`/fft`), press Microphone and speak: the picture answers each syllable clearly, soft speech included, and eases back. Play music: it moves to the end.
5. **Random** names what is showing. Leave it for 5 minutes, in full screen with the microphone on: it fades into another, and both carry on.
6. Repeat 2 to 5 in Safari on an iPhone.
7. **Audio-reactive dunes**, with the microphone on: a low voice bounces scattered big grains in front, vowels lift the sand at a middle distance, and "s" and "t" stir the far sand. Never all of it at once.
8. **Kaleidoscope**, preset "All in turn": choose it **first**, then press Microphone, because choosing a preset ends the microphone. Original, Snowflake, Mandala, Neon and Carpet fade into each other, 20 seconds each, and the name is under the picture. Whisper, then speak: soft speech moves the picture, louder speech moves it more, and low, middle and bright sounds each move their own part. In silence it is still.
9. On a phone, "Presets and settings" under the picture slides a panel up. The picture stays in view and follows each change. Close it with Close or by swiping its top bar down. The share buttons are at least 65.5 px high.
