# Contract: messages between the page and the app

**Implements**: FR-013 to FR-022, FR-024, FR-030 to FR-032 · **Decisions**: research R16 to R21, R27, R28, R30, R32 · **Code**: `app/Core/Bridge/` and `app/Maui/`; `web-client/src/app/bridge.js`

The page is the studio in the app's web view. The app is the C# program around it.

## Transport

1. Each message is one JSON object, sent as text. `t` names it.
2. Page to app: `window.HybridWebView.SendRawMessage(text)`; it arrives in `HybridWebView.RawMessageReceived`.
3. App to page: `HybridWebView.SendRawMessage(text)`; it arrives as the window event `HybridWebViewMessageReceived`, text in `event.detail.message`.
4. `InvokeDotNet` is not used: on Android it puts plain JSON into an HTTP header.
5. The app sends only on the UI thread. On Android messages arrive on another thread.
6. **Nothing the app does with a message may throw out of the handler**: on Android that ends the web view. A failed request is answered with `done` and `ok: false`.
7. Unknown messages and unknown fields are ignored on both sides.
8. A request with an `id` gets exactly one `done`. Ids are numbers that count up in the page.
9. The page's origin is `https://0.0.0.1` on Windows and Android, and `app://0.0.0.1` on Mac and iPhone, where a web view does not let an app answer `https` (research R27). The app refuses every other address (research R22, R28), so no other page can send messages.

`app/bridge-examples.json` holds one example of every message below. The C# tests and the JavaScript tests both read it.

## Page to app

| `t` | Fields | Meaning |
|---|---|---|
| `ready` | | The page listens now. The app forgets everything of an earlier page (stops the microphone, removes unfinished files) and answers `hello` |
| `mic.start` | `session` | Listen. An earlier session ends without an answer |
| `mic.pause`, `mic.resume` | `session` | The person pressed Pause or Play |
| `mic.stop` | `session` | End. No answer |
| `file.start` | `id`, `name`, `type`, `size` | A file of `size` bytes follows |
| `file.piece` | `id`, `index`, `data` | Piece number `index`, in base64 |
| `file.end` | `id` | All pieces were sent |
| `file.cancel` | `id` | Remove it. Answer: `done`, `error: "cancelled"` |
| `copy` | `id`, `text` | Put the text on the clipboard |
| `pick` | `id` | Let the person choose a settings file |
| `screen` | `full` | Enter or leave full screen |
| `awake` | `on` | Keep the screen on or not |
| `back.done` | `id`, `handled` | The answer to `back` |

## App to page

| `t` | Fields | Meaning |
|---|---|---|
| `hello` | `platform` (`windows`, `android`, `mac` or `ios`, which is the iPad too), `version` | The first message |
| `mic.state` | `session`, `state`; `config` with `on`; `why` with `paused`; `code` with `failed` | See below |
| `mic.spectra` | `session`, `first`, `count`, `hops`, `at`, `data` | See below |
| `file.next` | `id`, `index` | Send piece `index` now |
| `done` | `id`, `ok`; `where`, or `name` and `text`, or `error` | The end of a request |
| `screen` | `full` | Full screen is on or off now, also when the person left it with the system's own means |
| `back` | `id` | Android's Back was pressed |

## Listening

1. `mic.state` values:

| `state` | With | Meaning |
|---|---|---|
| `on` | `config: { sampleRate, fftSize, hopSize, bins }` | Sound is being analysed |
| `paused` | `why: "asked"` or `"hidden"` | The microphone is closed |
| `failed` | `code` | `mic-denied`, `mic-missing`, `busy` (another program holds it), `lost` (it stopped working) or `unreachable` (the sound analysis is missing or broken) |

2. The app listens only while the session is wanted (started, not paused, not stopped) **and** the app is visible. When it becomes visible again it continues by itself.
3. While the microphone is off, it is really closed, so the system shows no microphone sign.
4. `mic.spectra`: `count` spectra in a row, the first with number `first`.
   - Numbers start at 0 for a session and continue after a pause.
   - `data`: `count × bins` float32 values, little-endian, in base64url without padding.
   - `at`: when the last sample of the last spectrum was captured, in milliseconds since 1970, from the device's own capture time where it gives one.
   - `hops`: how many hops the app has analysed in this session.
5. Normally each message carries one or two spectra. If the UI thread is busy, those waiting go together in the next message. At most 86 wait; then the oldest are dropped. The page sees that as a gap before `first`.
6. The page's session (`nativeSession.js`):
   - timestamp of spectrum `i`: `i × hopSize / sampleRate`
   - end of spectrum `i` in a message: `at − (first + count − 1 − i) × hopSize / sampleRate × 1000`
   - latency: median over the last second of `Date.now()` minus that end
   - every spectrum is due when it arrives; of those more than 0.5 seconds late only the newest is shown
   - counts: `sent = hops`, `received`, `dropped` = gaps, `waiting = hops − received − dropped`

## Files

1. `file.start` → the app opens a temporary file and answers `file.next` with `index: 0`, or `done` with an error.
2. The page sends one piece at a time and waits for `file.next`, which the app sends after every piece it took, the last one too. When nothing is left to send, the page answers it with `file.end`. A piece has 786,432 bytes (a multiple of 3); the last one has the rest.
3. `file.end` → the app checks the size, gives the file its name, and answers `done` with `where`, for example `Pictures\Visualization Playground`, on the iPhone `Photos`.
4. Places and names: [data-model.md § 6](../data-model.md). The app uses only the last part of `name` and replaces characters the system does not allow.
5. Errors: `no-space`, `denied` (the system refused the folder, or Photos), `write-failed`, `cancelled`. After any of them no file is left.
6. On Android a file of more than one piece takes a quicker way: when `window.AppFiles` exists, the page waits for the first `file.next` and then calls `AppFiles.piece(id, index, data)` for one piece after the other. It returns `""` when the piece is written, otherwise an error of point 5. No `file.piece` and no more `file.next` are sent. `file.start`, `file.end`, `file.cancel` and `done` stay the same, also after an error. The interface is a small Java class in the app, because C#'s `[Export]` does not survive the trimming of a release build.

## Clipboard, picker, screen

1. `copy` → `done`. When it fails, the page shows the link in a text field, as on the website.
2. `pick` → `done` with `name` and `text`, or `error: "cancelled"`, or `error: "too-large"` above 2 MB (2,097,152 bytes).
   When the system refuses `copy` or `pick` for another reason, the error is `failed`.
3. `screen` → the app hides or shows the window frame or the system bars, then answers `screen`. The page changes its look only then.
4. `awake` is sent when a visualization starts or stops playing. The app also lets the screen sleep when it is not visible.

## Back (Android)

1. The app sends `back`. The page closes, in this order, the first thing that is open: full screen, a dialog, the settings panel. It answers `handled: true`, or `false` when nothing was open.
2. With `false` the app goes back in the web view's history if it can, otherwise it puts itself in the background.
3. Without an answer within 500 ms the app acts as with `false`.

On the iPhone and iPad there is no `back`: a swipe from the left edge goes back in the web view's own history.

## Check port (Mac and iPhone, only in a build with the check mode)

WebKit has no port like DevTools, so the app offers one of its own to the scripts in `app/checks/` (research R32). The page does not know of it, and no message above goes through it.

1. With `BH_PORT=<number>` the app listens on 127.0.0.1, on that port only. Without the variable, and in a Release build, there is no port.
2. One line of JSON in, one line out, with the same `id`.

| In | What happens | Out |
|---|---|---|
| `{ id, body, args }` | `body` runs in the page as the inside of an `async` function, with `args` as its variables | `{ id, value }`, or `{ id, error }` with the error's text |
| `{ id, native: "minimise" }`, `"hide"`, `"show"`, `"close"` | The same for the app's window | `{ id, value: true }` or `{ id, error }` |
| `{ id, native: "process" }` | Asks for the web view's own process, so that a script can end it | `{ id, value: <number> }` |
