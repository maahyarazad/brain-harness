# Brain Harness

Brain Harness is an MCP (Model Context Protocol) server built with ASP.NET Core (C#, .NET 11), with a small web **playground** for trying it out at `/playground` (it isn't linked from the site's pages). In the playground you can type or speak a prompt, watch Claude decide which of the server's tools to call, and run any tool or prompt template directly.

The web client's home page is the **Visualization Playground by Maahyar Azad** (`/` opens `/studio`; in the code it's still "the studio"): 28 generative and algorithmic visualizations (Mandelbrot and Julia sets, L-systems, the Game of Life, reaction–diffusion, boids, sorting and maze algorithms, and more). The catalog cards show a sample picture of each one. Each one has knobs to tune it, presets (including an "Animated sweep" that slowly moves a setting so the picture morphs, where you choose which settings it moves), and play/pause controls, and you can view any picture full screen, save your own versions, share them as links, or download them as images or videos. The Mandelbrot and Julia sets zoom with the mouse wheel, a pinch (touch screen or trackpad), or on-screen zoom buttons. A loading screen with a percentage shows while the site loads (the server serves the site and builds that page). It runs in the browser and doesn't need the server, except for the **Sync Audio Visual** section, which lists first. **While its visualizations listen, the microphone's sound is sent to the server** (the `/fft` WebSocket), which analyses it with FFTW and sends the spectra back; the sound is not stored. The audio-reactive fluid and the audio-reactive dunes move with music, singing, speech and other sounds, and ignore the room's steady noise: the fluid simulation swirls, and the dunes glide past, dark and steady, while the sound stirs up their dust ([`specs/006-sync-audio-visual/quickstart.md`](specs/006-sync-audio-visual/quickstart.md)). The section also has a Kaleidoscope with settings for its mirrors, colours and sensitivity, and Random, where the fluid, the dunes and the kaleidoscope take turns every 3 to 5 minutes ([`specs/007-kaleidoscope-random/quickstart.md`](specs/007-kaleidoscope-random/quickstart.md)). See [`specs/003-visualization-studio/quickstart.md`](specs/003-visualization-studio/quickstart.md), [`specs/004-studio-home-sweep/quickstart.md`](specs/004-studio-home-sweep/quickstart.md) and [`docs/adding-a-visualization.md`](docs/adding-a-visualization.md).

The studio is also an **app for Windows and Android** that works without a network: it listens to the microphone and analyses the sound on the device, with the same C# code and FFTW as the server ([`docs/app.md`](docs/app.md)).

Links to the site and to each visualization show a preview (title, summary and picture) in Slack, X, iMessage and the like. The build writes Open Graph tags into the pages, because link previews don't run JavaScript; see `web-client/build/openGraph.js`. The server chooses the right page for each address (`server/Site/`).

The longer-term goal is a versatile MCP server that connects to services like Slack and Telegram. The playground is where those integrations get built and tested.

## Folders

| Folder | What's in it |
|---|---|
| `server/` | The MCP server (C#: ASP.NET Core, the MCP SDK and the Anthropic SDK), which also serves the website: the built client, every page, and the loading screen (`server/public/`). One file per tool in `server/Mcp/Tools/`. |
| `audio/` | The sound analysis in C# (FFTW, and an FFT of its own for builds without it). |
| `tests/` | The C# tests, with the recorded answers of the earlier Node server. |
| `app/` | The Windows and Android apps (.NET MAUI), the scripts that check them, and `pack.ps1`, which makes the packages. |
| `native/fftw/` | Builds FFTW for Windows and Android. |
| `web-client/` | The playground and the Visualization Studio (Vite + React). Studio code is in `web-client/src/studio/`. |
| `docs/` | Guides: [`docs/adding-a-tool.md`](docs/adding-a-tool.md), [`docs/adding-a-visualization.md`](docs/adding-a-visualization.md), [`docs/app.md`](docs/app.md), [`docs/deploy.md`](docs/deploy.md). |
| `deploy/` | EC2 setup script, systemd service and nginx config (nginx just forwards to the server). |
| `.github/workflows/` | GitHub Actions that deploy the server and the web client to EC2 when you start them, and run the tests for pull requests. The apps are built on your own computer. |
| `specs/` | The feature specs, plans and tasks this was built from. |
| `fft.c` | The analysis in C, the reference that the C# and the JavaScript versions are tested against. |

## Run it

You need the [.NET SDK 11](https://dotnet.microsoft.com/download) (the version in `global.json`), Node.js 22.9+ for the web client, and an Anthropic API key for the chat. Use Chrome or Edge for voice input.

The Sync Audio Visual section also needs FFTW:

- **Windows**: run `native/fftw/build.ps1 windows` once (needs Visual Studio's C++ tools). Without them, add `-p:UseFftw=false` to the `dotnet` commands: a slower FFT in C# takes its place.
- **Ubuntu**: `sudo apt-get install -y libfftw3-single3`

`ffmpeg` is needed only for `/fft?format=encoded`, which the studio doesn't use.

```bash
# Terminal 1: server
cp server/.env.example server/.env          # then set ANTHROPIC_API_KEY=... in it
dotnet run --project server -- --check      # shows the settings, and what is missing
dotnet run --project server                 # http://127.0.0.1:3000

# Terminal 2: playground
cd web-client
npm install
npm run dev               # studio: http://localhost:5173 · playground: http://localhost:5173/playground
                          # catalog pictures (dev only): http://localhost:5173/studio/__thumbnails
                          # frame-time measurements (dev only): http://localhost:5173/studio/__bench
                          # add ?gpu=off to any visualization to force its non-GPU path
```

**The API key lives only in `server/.env`.** That file is git-ignored, and the browser never sees the key. The playground talks to the server through Vite's dev proxy.

The settings for sound, the FFT and the limits of `/fft` are in [`server/media.config.jsonc`](server/media.config.jsonc), with comments. To pick a different model, set `ANTHROPIC_MODEL` in `server/.env` (default `claude-sonnet-5-5`).

The server also serves the built client from `web-client/dist` (or `WEB_ROOT`): run `npm run build` in `web-client/` and open http://127.0.0.1:3000 to see the loading screen and the pages exactly as deployed.

## The apps

```text
cd web-client; npm ci; npm run build:app; cd ..                 the studio's page for the apps
dotnet build app/Maui -f net11.0-windows10.0.19041.0 -t:Run     the Windows app
dotnet build app/Maui -f net11.0-android -t:Run                 the Android app, on a phone or in the emulator
app/pack.ps1 windows                                            a package to install; also: android
```

What to install first, the signing key, installing, updates, and what FFTW's licence means for giving the apps to others: [`docs/app.md`](docs/app.md).

The website has a section "Get the app" (`/studio?view=apps`). It offers the packages that you copy to the server ([`docs/app.md` § Releasing](docs/app.md#releasing)). The apps are built without it.

## Endpoints

| Endpoint | For |
|---|---|
| `POST /mcp` | External MCP clients (Claude Desktop, Cursor, …): stateless Streamable HTTP |
| `GET /health` | Health check |
| `/api/*` | The playground: chat, list and run tools and prompts. See [the contract](specs/008-csharp-maui/contracts/server-http.md) |
| `GET /fft` (WebSocket) | Live audio in, FFTW spectra out: the studio's microphone. See [the contract](specs/008-csharp-maui/contracts/server-fft.md) |

## Deploy

Two GitHub Actions workflows deploy to EC2. You start them by hand (**Actions → Run workflow**): a push or a merge deploys nothing. A new server is checked and tried before it takes over, and the old one comes back by itself if the new one does not answer. One-time setup and the required secrets are in [`docs/deploy.md`](docs/deploy.md).

## Tests

```bash
dotnet test --solution BrainHarness.slnx   # uses a fake Claude, so no API calls; tests that need FFTW or ffmpeg
                                           # skip when they are missing (REQUIRE_NATIVE=1 makes them required)
bash deploy/swap.test.sh                   # the switch to a new server, in a temporary folder
cd web-client && npm test            # the jsdom suite: no browser needed
cd web-client && npm run test:gpu    # real shaders in headless Chromium (software WebGL2); run `npx playwright install chromium` once
cd web-client && npm run test:all    # both
node app/checks/windows.mjs          # presses the buttons of the Windows app; also: android.mjs, video.mjs (docs/app.md)
```

Manual checks for every feature are in [`specs/001-brain-harness-test-ui/quickstart.md`](specs/001-brain-harness-test-ui/quickstart.md).

## Add your own tool

See [`docs/adding-a-tool.md`](docs/adding-a-tool.md). It's one new file, and the tool appears in the playground and over `/mcp` automatically.

## Licence

The Visualization Playground and everything else in this repository is free software under the [GNU General Public License, version 3](LICENSE), without any warranty. Other people's work in it keeps its own licence: the font's is in [`OFL.txt`](web-client/src/studio/fonts/OFL.txt), and those of the libraries in the apps are in [`app/licences.txt`](app/licences.txt).
