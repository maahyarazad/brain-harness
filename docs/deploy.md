# Deploying Brain Harness to EC2

Two GitHub Actions workflows deploy to `ubuntu@13.63.233.210`, under `/var/www/brain-harness`. **You start them by hand: a push or a merge deploys nothing.**

| Workflow | Needed after a change in | Does |
|---|---|---|
| `.github/workflows/deploy-server.yml` | `server/`, `audio/`, `deploy/`, `global.json` or `Directory.*.props` | tests → asks the instance for its processor → builds the C# server for it → uploads it to `server.next` beside the running one → writes its `.env` from secrets → runs `swap.sh` → installs the nginx site → checks `/health` |
| `.github/workflows/deploy-web-client.yml` | `web-client/` | tests → builds → uploads `dist/` to `/var/www/brain-harness/web-client` |

For a pull request the server workflow only runs the tests. The apps are not built on GitHub: [`app.md`](app.md).

**The switch** (`deploy/swap.sh`, uploaded to `/var/www/brain-harness/deploy/`):

1. Installs `libfftw3-single3` and `ffmpeg` if they are missing.
2. Runs the new server's `--check`: settings, FFTW, ffmpeg and the website's files.
3. Starts it on port 3001, asks `/health`, and ends it. **Until here nothing that runs is changed.**
4. Stops the service, moves `server` to `server.prev` and `server.next` to `server`, installs the unit file and starts the service.
5. If `/health` does not answer within 30 seconds, the old folder and the old unit file are put back and started, and the workflow fails. The version that failed is left in `server.next`, to look at.

Open `/fft` connections are closed with a goodbye (code 1001) when the server stops.

**Going back by hand**, on the instance:

```bash
/var/www/brain-harness/deploy/swap.sh --back     # exchanges server and server.prev; run it again to go forward
```

The server contains its own .NET: nothing of .NET is installed on the instance. FFTW is used as a library inside the server, so there are no `fft` processes any more. Node.js and `/var/www/brain-harness/fft` are left from the earlier Node server; `server.prev` needs them only as long as it still holds that server.

**The studio uses `/fft`**: while a Sync Audio Visual visualization listens, the browser sends the microphone's sound there and gets the spectra back. The sound is analysed in memory and not stored.

How it runs on the instance:

```text
browser ──► nginx :80, :443 ──► BrainHarness.Server on 127.0.0.1:3000 (systemd: brain-harness)
           │                     ├─ /                    the website, from /var/www/brain-harness/web-client
           │                     ├─ /api, /health, /mcp
           │                     └─ /fft                 WebSocket: sound in, spectra out
           └─ /downloads/        the packages of the apps, which nginx sends itself, from /var/www/brain-harness/downloads
```

**The packages of the apps** are copied into `/var/www/brain-harness/downloads` by hand ([`app.md` § Releasing](app.md#releasing)). No deploy touches that folder: it is beside `web-client/` and `server/`, whose content each deploy replaces. A Windows download has 96 to 121 MB. The instance had 20 GB free on 2026-12-31, and Amazon may charge for the traffic when many people download.

nginx passes the WebSocket upgrade on for `/fft` (`location = /fft` in `deploy/nginx-brain-harness.conf`), with 120 s timeouts so the server's own 60 s idle limit decides when a quiet connection closes.

Port 3000 is not exposed. The playground calls `/api` on the same origin. To let another website call the API, set `CORS_ORIGIN` (`server/.env.example`).

## 1. One-time instance setup

The setup script installs nginx, rsync, ffmpeg and FFTW, the systemd service, and the nginx site, replacing the default site. Run it once from your machine:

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

Merging into `main` changes nothing on the website. Go to **Actions → Deploy server / Deploy web client → Run workflow**, choose the branch (normally `main`), and start the one that the table above names, or both. On a new instance run the web client first, because the server's check looks for the website's files. Then open https://visualization-playground.space/.

## Troubleshooting (on the instance)

```bash
sudo systemctl status brain-harness       # is the server running?
journalctl -u brain-harness -n 100        # server logs
sudo nginx -t && sudo systemctl reload nginx
curl -s 127.0.0.1:3000/health
cd /var/www/brain-harness/server && ./BrainHarness.Server --check   # settings, FFTW, ffmpeg, website (never shows the key)
ls -d /var/www/brain-harness/server*      # server, server.prev (the version before), server.next (one that failed)
```

## ⚠️ Before sharing the URL

The playground and `/api/chat` are **public and unauthenticated**. Anyone who finds the URL can send prompts that are billed to your Anthropic key. CORS doesn't stop this: it only restricts browsers, not scripts. Restrict the security group's port 80 to your own IP, or add authentication, before leaving it running. A spend limit on the Anthropic key also helps.

`/fft` is public too. It is limited to 16 listeners at once (`MAX_CONNECTIONS`), refuses other websites' pages (`Origin`), drops audio it cannot keep up with, and closes a connection after 60 s without audio. Each listener uses about 1.4 Mbit/s in each direction.
