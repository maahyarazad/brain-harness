# Contract: the studio built for the app

**Implements**: FR-011, FR-012, FR-018, FR-023, FR-030, FR-036 · **Decisions**: research R14, R15, R22, R33 · **Code**: `web-client/vite.app.config.js`, `web-client/build/appBuild.js`, `web-client/src/app/`

## Build

1. `npm run build:app` in `web-client/` runs `vite build --config vite.app.config.js` and writes `web-client/dist-app/` (ignored by git).
2. It is a normal production build. **Never use `--mode`**: 19 modules add test hooks whenever the mode is not `production`.
3. `npm run build` and the website stay byte for byte independent of the app's files.
4. `app/Maui` packs `dist-app/**` as `wwwroot/**`. When the folder is missing, the C# build stops with: `Run "npm run build:app" in web-client first.`

## Swapped modules

`build/appBuild.js` replaces each module on the left, wherever it is imported, by the one on the right. Both export the same names. A test compares them.

| Website (`src/`) | App (`src/app/`) | Exports |
|---|---|---|
| `studio/core/host.js` *(new)* | `host.js` | `IN_APP`, `shareOrigin`, `saveFile`, `copyText`, `pickSettingsFile`, `keepAwake` |
| `studio/core/wording.js` *(new)* | `wording.js` | every text that differs (below) |
| `studio/core/fullscreen.js` | `fullscreen.js` | `FULLSCREEN_EVENTS`, `fullscreenSupported`, `isFullscreen`, `enterFullscreen`, `exitFullscreen` |
| `studio/audio/audioSession.js` | `nativeSession.js` | `MIC_CONSTRAINTS`, `browserAudioDeps`, `audioSupported`, `createAudioSession` |
| `studio/components/Downloads.jsx` *(only the website offers the apps)* | `NoDownloads.jsx` | `default`, `HAS_DOWNLOADS`, `DOWNLOADS_LINK` |
| `App.jsx` (the chat playground) | `NoPlayground.jsx` | `default` |

Everything about the downloads is in `Downloads.jsx` or in a file that only it imports: `components/downloads.css`, `core/downloadAddress.js`. `StudioPage.jsx`, which is in the apps too, takes even the link's text from there. So the apps' files are the same, byte for byte, whatever the website offers.

Only in the app: `main.jsx` (starts the bridge, then the studio), `bridge.js`, `back.js`, `app.css`.

### `host.js`

| Name | Website | App |
|---|---|---|
| `IN_APP` | `false` | `true` |
| `shareOrigin()` | `window.location.origin` | `https://visualization-playground.space` |
| `saveFile(blob, filename, { onProgress })` | Today's download link. Resolves at once to `{ ok: true, message: null }` | `file.*` messages. Resolves to `{ ok, message }`, for example `Saved to Pictures\Visualization Playground.` |
| `copyText(text)` | `navigator.clipboard.writeText` | `copy` |
| `pickSettingsFile` | `null`: the page's own file field is used | `() => Promise<{ name, text } \| null>` |
| `keepAwake(on)` | Does nothing | `awake` |

`exportFile.js`'s `downloadBlob` calls `saveFile`. Its callers show `message` when there is one, so the website shows exactly what it shows today.

### `wording.js`

| Name | Website (unchanged text) | App |
|---|---|---|
| `SOUND_PATH_RATE` | "The sound is sent to this site's server, where the FFTW library splits it into frequencies 86 times a second; nothing is stored there." | "The FFTW library splits the sound into frequencies 86 times a second, on this device. Nothing is sent or stored." |
| `SOUND_PATH` | The same without "86 times a second" | The same without "86 times a second" |
| `FLUID_SUMMARY`, `DUNES_SUMMARY` | Lines 24 and 25 of `catalog.js` | "analysed on this device" instead of "on the server" |
| `CONNECTION_TITLE`, `CONNECTION_NOTE` | `WebSocket /fft (PCM)` and its note | `FFTW on this device` · "Sound analysed by the app, and the spectra the picture received." |
| `AUDIO_MESSAGES` | The table in `messages.js` | The same codes, with the system's settings instead of the browser's (below) |
| `SAVED_NOT_HERE`, `MINE_UNAVAILABLE`, `MINE_EMPTY`, `SAVE_HELP`, `STORAGE_FULL`, `STORAGE_BLOCKED` | Today's texts | "this app" and "this device" instead of "this browser" |
| `FULLSCREEN_REFUSED`, `RECORD_UNSUPPORTED`, `RECORD_HIDDEN`, `NO_WEBGL`, `NO_WEBGL2_DUNES`, `GESTURE_TEXT` | Today's texts | The same without "browser" and "tab" |
| `LICENCES` | `null` | `/licences.txt`: the catalog and "My visualizations" show a small "Licences" link at the bottom, which opens the text in a dialog |

With `VITE_USE_FFTW=false` the app's texts do not name FFTW, and its part is left out of `licences.txt`.

The app's microphone messages:

| Code | Windows | Android | Mac | iPhone and iPad |
|---|---|---|---|---|
| `mic-denied` | "Windows doesn't let this app use the microphone. Allow it in Settings, Privacy & security, Microphone: turn on access for desktop apps." | "The app may not use the microphone. Allow it in Android's settings, under Apps, Visualization Playground, Permissions." | "The app may not use the microphone. Allow it in System Settings, Privacy & Security, Microphone." | "The app may not use the microphone. Allow it in Settings, under Visualization Playground." |
| `mic-missing` | "No microphone was found." | the same | the same | the same |
| `busy` | "Another program is using the microphone. Close it, then try again." | the same | the same | "Another app is using the microphone. Close it, then try again." |
| `lost` | "The microphone stopped working." | the same | the same | the same |
| `unreachable` | "The sound analysis could not start." | the same | the same | the same |

All five offer Try again. The system is known from `hello`.

## The page

1. `index.html` without the Google tag and without the inline script after it, with the title "Visualization Playground".
2. In the head, before anything else: a content security policy that allows only the app's own files: `default-src 'self'; script-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'`.
3. Right after it `<script src="/_framework/hybridwebview.js"></script>`, before the app's own script. MAUI provides that file. The plugin adds both tags in one step after Vite's own work (`order: "post"`): added in two steps, they end up in the wrong order.
4. `main.jsx` starts the bridge, waits for `hello` (at most 2 seconds; without it the system is guessed from the browser's name), and only then imports `../main.jsx`. So `wording.js` can choose its texts when it is loaded.
5. The studio starts at `/`, which becomes `/studio` in the page. A reload asks the app for `/studio/julia`, which it answers with `index.html`.

## Full screen in the page

`app/fullscreen.js` puts the class `app-fullscreen` on the element, after the app answered `screen`, and fires `fullscreenchange` on `document`, so `Viewer.jsx` works unchanged. `app.css` gives that class the whole window (`position: fixed; inset: 0`) and the same rules as `.canvas-wrap:fullscreen` in `studio.css`. Esc leaves it on Windows.

## Checks on the finished build

At its end, `npm run build:app` reads every file in `dist-app/` and fails unless:

1. None of these texts appears, in any capitalisation: `googletagmanager`, `dataLayer`, `this site`, `this browser`, `the browser`, `your browser`, `the tab`, `audio analysis server` (the texts of `fftClient.js`), `/api/chat`, `get the app`, `downloads.json` (the address of the list). All of them are in the website's build today, so the test really looks for something.
2. The only web addresses are `https://visualization-playground.space`, `http://www.w3.org/…` (names, never loaded) and `https://reactjs.org/docs/error-decoder.html` (in React's error texts).
3. There is no `og/`, no `boot-assets.json` and no `capture.worklet` file.
4. All 29 catalog pictures, the fonts and `licences.txt` are there. The first two rules do not hold for `licences.txt`, which is only shown as text.
