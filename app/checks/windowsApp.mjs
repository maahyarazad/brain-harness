// Starts the Windows app for a check, and stops only the one it started. Nothing of the person's is touched.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, sleep, until } from "./devtools.mjs";
import { watch } from "./studio.mjs";

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** The program to check: the one named, or the Debug build. */
export function findProgram(named) {
  const program = named ?? fileURLToPath(new URL("../Maui/bin/Debug/net11.0-windows10.0.19041.0/win-x64/VisualizationPlayground.exe", import.meta.url));
  if (existsSync(program)) return program;
  console.error(`The app has not been built: ${program}\nRun: dotnet build app/Maui -f net11.0-windows10.0.19041.0`);
  process.exit(2);
}

/** Runs `work` with the app and its own folder for files and for the web view. The app is stopped afterwards. `env`: more variables. */
export async function withApp(program, tone, work, env = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), "studio-check-"));
  const port = await freePort();
  const from = Date.now();
  const app = spawn(program, [], {
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !Object.keys(env).some((n) => n.toUpperCase() === name.toUpperCase()))),
      ...env,
      BH_TONE: String(tone),
      BH_FILES: folder,
      WEBVIEW2_USER_DATA_FOLDER: path.join(folder, "web"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
  });
  let ended = null;
  app.on("error", (error) => (ended = error.message));
  app.on("exit", (code) => (ended ??= `it ended with ${code}`));
  try {
    const page = await connect(port).catch((error) => {
      throw new Error(ended ? `The app did not stay open: ${ended}` : error.message);
    });
    const seen = watch(page);
    const files = {
      list: () => readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name),
      read: (name) => readFileSync(path.join(folder, name)),
      write: (name, text) => writeFileSync(path.join(folder, name), text),
    };
    await work({ page, seen, files, folder, app, port, startedAfter: Date.now() - from, ended: () => ended });
    page.close();
  } finally {
    app.kill();
    await until(() => ended, "the end of the app").catch(() => {});
    // The web view's own programs end a little later and hold their files until then
    for (let i = 0; i < 20; i++) {
      try {
        rmSync(folder, { recursive: true, force: true });
        break;
      } catch {
        await sleep(250);
      }
    }
  }
}
