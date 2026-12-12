# Deploying Brain Harness to EC2

Three GitHub Actions workflows deploy to `ubuntu@13.63.233.210`, under `/var/www/brain-harness`:

| Workflow | Runs when | Does |
|---|---|---|
| `.github/workflows/deploy-server.yml` | push to `main` touching `server/**`, or run manually | tests → uploads `server/` to `/var/www/brain-harness/server` → writes `.env` from secrets → `npm ci --omit=dev` → restarts the `brain-harness` service → checks `/health` |
| `.github/workflows/deploy-web-client.yml` | push to `main` touching `web-client/**`, or run manually | tests → builds → uploads `dist/` to `/var/www/brain-harness/web-client` → checks the page loads |
| `.github/workflows/deploy-fft.yml` (**Deploy FFT**) | push to `main` touching `fft.c`, or run manually | builds `fft.c` and runs its checks on the runner (`fftProgram.test.js`, and `fftFixture.test.js`: the studio's parity fixture is still `fft.c`'s output) → installs `build-essential libfftw3-dev` on the instance if missing → compiles `fft.c` there → checks the new build (1 s of input must give exactly 176,472 bytes) → keeps the old one as `fft.prev` and swaps the new one in as `/var/www/brain-harness/fft/fft` |

**The FFTW program is only ever built by Deploy FFT.** The server deploy never compiles it, replaces it or deletes it: it only writes `FFT_BIN=/var/www/brain-harness/fft/fft` to the server's `.env` and installs `ffmpeg` (for `/fft?format=encoded`) if it is missing. Its tests build a throwaway copy of `fft.c` on the runner, which is never uploaded. The swap is an atomic rename, so open `/fft` connections keep the old program until they close and nobody is disconnected; no server restart is needed. To roll back, run `mv -f fft.prev fft` in `/var/www/brain-harness/fft`, or revert `fft.c` on `main` (which runs Deploy FFT again).

**The studio does not use `/fft` any more.** Since 2026-12-12 the Sync Audio Visual visualizations analyse the microphone in the browser (in GLSL on the graphics card, or on the CPU), so the web client never connects to `/fft`. The endpoint stays deployed for other clients. The browser analysis is tested against a committed recording of `fft.c`'s output (`web-client/src/__tests__/fixtures/fftc-parity.f32`), and Deploy FFT runs `fftFixture.test.js` to prove that the recording still matches `fft.c`: a change to `fft.c` that would break the parity fails on the runner, before anything is deployed. When `fft.c` changes on purpose, regenerate the fixture with `server/test/manual/makeFftFixture.js` and commit it with the change.

How it runs on the instance:

```text
browser ──► nginx :80 ─┬─ /            → /var/www/brain-harness/web-client (static)
                       ├─ /api, /health, /mcp → Node on 127.0.0.1:3000 (systemd: brain-harness)
                       └─ /fft (WebSocket upgrade; other clients, not the studio) → Node → one /var/www/brain-harness/fft/fft process per listener
```

nginx passes the WebSocket upgrade on for `/fft` (`location = /fft` in `deploy/nginx-brain-harness.conf`), with 120 s timeouts so the server's own 60 s idle limit decides when a quiet connection closes.

Port 3000 is not exposed. The playground calls `/api` on the same origin. The server also allows CORS from `http://ec2-13-63-233-210.eu-north-1.compute.amazonaws.com`, in case you set `API_BASE_URL` to call it directly.

## 1. One-time instance setup

The setup script installs Node 22, nginx and rsync, the systemd service, and the nginx site, replacing the default site. Run it once from your machine:

```bash
scp -i <your-key.pem> -r deploy ubuntu@13.63.233.210:/tmp/brain-harness-deploy
ssh -i <your-key.pem> ubuntu@13.63.233.210 'bash /tmp/brain-harness-deploy/setup-ec2.sh'
```

Make sure the EC2 security group allows inbound **HTTP (80)**.

## 2. GitHub settings

In the repository, go to **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Secret | `EC2_SSH_KEY` | The full contents of the instance's **private** key (`.pem`), including the `BEGIN`/`END` lines |
| Secret | `ANTHROPIC_API_KEY` | Your Anthropic API key |
| Variable (optional) | `ANTHROPIC_MODEL` | Defaults to `claude-sonnet-5-5` |
| Variable (optional) | `API_BASE_URL` | Leave unset (same origin through nginx). Set it only to call the API on another origin. |

## 3. Deploy

Push to `main`, or go to **Actions → Deploy FFT / Deploy server / Deploy web client → Run workflow**. On a new instance, run **Deploy FFT** once first (until it has, `/fft` connections close with "analysis stopped" and the server logs a warning at start-up), then the server, then the web client. Then open http://ec2-13-63-233-210.eu-north-1.compute.amazonaws.com/.

## Troubleshooting (on the instance)

```bash
sudo systemctl status brain-harness       # is the server running?
journalctl -u brain-harness -n 100        # server logs
sudo nginx -t && sudo systemctl reload nginx
curl -s 127.0.0.1:3000/health
ls -l /var/www/brain-harness/fft          # the FFTW program (fft, fft.c, fft.prev), installed by Deploy FFT
head -c 176400 /dev/zero | /var/www/brain-harness/fft/fft | wc -c   # 176472: the program works
pgrep -a fft                              # one per open /fft connection
```

## ⚠️ Before sharing the URL

The playground and `/api/chat` are **public and unauthenticated**. Anyone who finds the URL can send prompts that are billed to your Anthropic key. CORS doesn't stop this: it only restricts browsers, not scripts. Restrict the security group's port 80 to your own IP, or add authentication, before leaving it running. A spend limit on the Anthropic key also helps.

`/fft` is public too. It is limited to 16 listeners at once (`MAX_CONNECTIONS`), refuses other websites' pages (`Origin`), drops audio it cannot keep up with, and closes a connection after 60 s without audio. Each listener uses about 1.4 Mbit/s in each direction.
