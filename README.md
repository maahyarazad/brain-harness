# Brain Harness

Brain Harness is an MCP (Model Context Protocol) server built on Fastify, with a small web **playground** for trying it out at `/playground` (it isn't linked from the site's pages). In the playground you can type or speak a prompt, watch Claude decide which of the server's tools to call, and run any tool or prompt template directly.

The web client's home page is the **Visualization Playground by Maahyar Azad** (`/` opens `/studio`; in the code it's still "the studio"): 29 generative and algorithmic visualizations (Mandelbrot and Julia sets, L-systems, the Game of Life, reaction–diffusion, boids, sorting and maze algorithms, and more). The catalog cards show a sample picture of each one. Each one has knobs to tune it, presets (including an "Animated sweep" that slowly moves a setting so the picture morphs, where you choose which settings it moves), and play/pause controls, and you can view any picture full screen, save your own versions, share them as links, or download them as images or videos. The Mandelbrot and Julia sets zoom with the mouse wheel, a pinch (touch screen or trackpad), or on-screen zoom buttons. A loading screen with a percentage shows while the site loads (the Node server serves the site and builds that page). It runs entirely in the browser and doesn't need the server, the **Sync Audio Visual** section included. That section lists first. Its audio-reactive fluid and audio-reactive dunes analyse the microphone in the browser, with the same FFT as `fft.c` (FFTW): in GLSL on the graphics card where WebGL 2 allows it, otherwise on the CPU. They move with your voice and ignore other sounds: the fluid simulation swirls, and the dunes glide past, dark and steady, while your voice stirs up their dust ([`specs/006-sync-audio-visual/quickstart.md`](specs/006-sync-audio-visual/quickstart.md)). The section also has a Kaleidoscope that your voice changes slightly, Kaleidoscope custom with settings for it, and Random, where the fluid, the dunes and the kaleidoscope take turns every 3 to 5 minutes ([`specs/007-kaleidoscope-random/quickstart.md`](specs/007-kaleidoscope-random/quickstart.md)). See [`specs/003-visualization-studio/quickstart.md`](specs/003-visualization-studio/quickstart.md), [`specs/004-studio-home-sweep/quickstart.md`](specs/004-studio-home-sweep/quickstart.md) and [`docs/adding-a-visualization.md`](docs/adding-a-visualization.md).

Links to the site and to each visualization show a preview (title, summary and picture) in Slack, X, iMessage and the like. The build writes Open Graph tags into the HTML that nginx serves, because link previews don't run JavaScript; see `web-client/build/openGraph.js`. The Node server chooses the right page for each address (`server/src/routes/site.js`).

The longer-term goal is a versatile MCP server that connects to services like Slack and Telegram. The playground is where those integrations get built and tested.

## Folders

| Folder | What's in it |
|---|---|
| `server/` | The MCP server (Fastify + MCP SDK + Anthropic SDK), which also serves the website: the built client, every page, and the loading screen (`server/public/`). One file per tool in `server/src/mcp/tools/`. |
| `web-client/` | The playground and the Visualization Studio (Vite + React). Studio code is in `web-client/src/studio/`. |
| `docs/` | Guides: [`docs/adding-a-tool.md`](docs/adding-a-tool.md), [`docs/adding-a-visualization.md`](docs/adding-a-visualization.md), [`docs/deploy.md`](docs/deploy.md). |
| `deploy/` | EC2 setup script, systemd service and nginx config (nginx just forwards to the Node server). |
| `.github/workflows/` | GitHub Actions that deploy the server and the web client to EC2. |
| `specs/` | The feature specs, plans and tasks this was built from. |

## Run it

You need Node.js 22.9+ and an Anthropic API key. Use Chrome or Edge for voice input. The Sync Audio Visual section needs only the browser. A C compiler, FFTW and ffmpeg (`sudo apt-get install -y build-essential libfftw3-dev ffmpeg`, or `brew install fftw ffmpeg`) are needed only for the server's `/fft` tests and the parity fixture (`server/test/native/fftFixture.test.js`).

```bash
# Terminal 1: server
cd server
npm install
cp .env.example .env      # then set ANTHROPIC_API_KEY=... in .env
npm run build:fft         # optional: compiles ../fft.c (FFTW) to ../fft, for /fft and its tests
npm run dev               # http://127.0.0.1:3000

# Terminal 2: playground
cd web-client
npm install
npm run dev               # studio: http://localhost:5173 · playground: http://localhost:5173/playground
                          # catalog pictures (dev only): http://localhost:5173/studio/__thumbnails
                          # frame-time measurements (dev only): http://localhost:5173/studio/__bench
                          # add ?gpu=off to any visualization to force its non-GPU path
```

**The API key lives only in `server/.env`.** That file is git-ignored, and the browser never sees the key. The playground talks to the server through Vite's dev proxy.

To pick a different model, set `ANTHROPIC_MODEL` in `server/.env` (default `claude-sonnet-5-5`).

The server also serves the built client from `web-client/dist` (or `WEB_ROOT`): run `npm run build` in `web-client/` and open http://127.0.0.1:3000 to see the loading screen and the pages exactly as deployed.

## Endpoints

| Endpoint | For |
|---|---|
| `POST /mcp` | External MCP clients (Claude Desktop, Cursor, …): stateless Streamable HTTP |
| `GET /health` | Health check |
| `/api/*` | The playground: chat, list and run tools and prompts. See [the contract](specs/001-brain-harness-test-ui/contracts/http-api.md) |
| `GET /fft` (WebSocket) | Live audio in, FFTW spectra out. Kept for other clients; the studio no longer uses it. See [the contract](specs/006-sync-audio-visual/contracts/fft-websocket.md) |

## Deploy

Pushing to `main` deploys to EC2 through GitHub Actions workflows. The FFTW program `fft.c` (at the repository root) has its own workflow, **Deploy FFT**, which is the only thing that compiles it on the server. One-time setup and the required secrets are in [`docs/deploy.md`](docs/deploy.md).

## Tests

```bash
cd server && npm test        # uses a fake Claude client, so no API calls; the /fft tests that need the
                             # compiled fft.c or ffmpeg skip when they are missing (REQUIRE_NATIVE=1 makes them required)
cd web-client && npm test            # the jsdom suite: no browser needed
cd web-client && npm run test:gpu    # real shaders in headless Chromium (software WebGL2); run `npx playwright install chromium` once
cd web-client && npm run test:all    # both
```

Manual checks for every feature are in [`specs/001-brain-harness-test-ui/quickstart.md`](specs/001-brain-harness-test-ui/quickstart.md).

## Add your own tool

See [`docs/adding-a-tool.md`](docs/adding-a-tool.md). It's one new file and one line in `server/src/mcp/tools/index.js`, and the tool appears in the playground and over `/mcp` automatically.
