# Quickstart: checking it

Tests need Node 22.19 or later. With an older one, put `npx -y -p node@24 -- node` in front of the program:

```powershell
cd web-client
npx -y -p node@24 -- node node_modules/vitest/vitest.mjs run
npx -y -p node@24 -- node node_modules/vitest/vitest.mjs run --config vitest.gpu.config.js --maxWorkers=4
npm run build
npm run build:app
cd ..
dotnet test --solution BrainHarness.slnx
npx -y -p node@24 -- node app/checks/windows.mjs
```

## The recording before the fix (task T003)

In the installed app 1.0.0: open **Kaleidoscope custom**, press **Microphone**, then

1. be silent for 10 s, 2. speak for 10 s, 3. hold one note for 5 s, 4. play music for 15 s, 5. press **Download data**.

The file lands in `Downloads\Visualization Playground`. It holds levels, no sound. While it listens, note "frames per second" and "dropped" in the panels.

Expected with a sound microphone path: about 86 frames a second, nothing dropped, levels that follow the four parts, and `voiceActive` false for most of the note and the music.

## Story 1, with a real microphone, website and installed app

| Do | Expect |
|---|---|
| Nothing, 10 s | the picture rests |
| Play a song for 30 s | it moves to the end, then rests within 2 s |
| Hold a note for 8 s | it moves all the time |
| Speak, then whisper, then clap | it answers each; whispering needs the preset All in turn |
| Switch on a fan | it moves at first, and rests after at most 15 s |
| The same in the fluid, the dunes and Random | the same |
| Open Julia set | no Microphone button |

## Story 2

1. The section has four cards; "Kaleidoscope" has Presets and Settings.
2. `/studio/kaleidoscope` and `/studio/kaleidoscope-custom` both open it.
3. A saved visualization of each old kind opens. So does an imported file with both.

## Story 3

1. Before anything is copied: `npm run dev` in `web-client/`, then http://localhost:5173/studio?view=apps shows two Windows files of version 1.0.1.
2. After copying: `node app/release.mjs --check` says that 2 files are complete.
3. On another computer: download, compare the SHA-256, install, try Story 1.
4. With 1.0.0 installed: the new installer updates it, and "My visualizations" is unchanged.
