// Starts the Windows app (Debug build) with a tone instead of the microphone, presses its buttons, and compares what it
// shows and saves:   node app/checks/windows.mjs
// The app's window is on the screen meanwhile, about a minute. It uses its own folder for files and for the web view, so
// nothing of the person's is touched, and stops only the app it started.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, sleep, until } from "./devtools.mjs";
import { TONE, checkSignal, checkStudio, createReport, watch } from "./studio.mjs";

const PROGRAM = fileURLToPath(new URL("../Maui/bin/Debug/net11.0-windows10.0.19041.0/win-x64/VisualizationPlayground.exe", import.meta.url));
const program = process.argv[2] ?? PROGRAM;
if (!existsSync(program)) {
  console.error(`The app has not been built: ${program}\nRun: dotnet build app/Maui -f net11.0-windows10.0.19041.0`);
  process.exit(2);
}

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** Runs `work` with the app, which is stopped afterwards. */
async function withApp(tone, work) {
  const folder = mkdtempSync(path.join(tmpdir(), "studio-check-"));
  const port = await freePort();
  const from = Date.now();
  const app = spawn(program, [], {
    env: {
      ...process.env,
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
    await work({ page, seen, files, app, port, startedAfter: Date.now() - from, ended: () => ended });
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

/** Minimises the window of the app, or brings it back, as Windows' own buttons do. */
function showWindow(app, command) {
  const script = `$w = Add-Type -PassThru -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c);'
    [void]$w::ShowWindow((Get-Process -Id ${app.pid}).MainWindowHandle, ${command})`;
  execFileSync(path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"), ["-NoProfile", "-Command", script]);
}

const report = createReport();
const { step } = report;
console.log(program);

await withApp(TONE, async (o) => {
  console.log(`  the page answers after ${(o.startedAfter / 1000).toFixed(1)} s`);
  await checkStudio({ ...o, step });

  await step("Minimised, it stops listening, and goes on by itself", async () => {
    const { page, app } = o;
    await page.open("/studio/audio-dunes");
    await page.run(() => {
      window.states = [];
      window.addEventListener("HybridWebViewMessageReceived", ({ detail }) => {
        const m = JSON.parse(detail.message);
        if (m.t === "mic.state") window.states.push([m.state, m.why].filter(Boolean).join(" "));
      });
    });
    await page.click("Microphone");
    await page.until(() => window.states.at(-1) === "on", "listening");
    const SW_MINIMIZE = 6;
    const SW_RESTORE = 9;
    showWindow(app, SW_MINIMIZE);
    await page.until(() => window.states.at(-1) === "paused hidden", "the pause while it is minimised");
    showWindow(app, SW_RESTORE);
    await page.until(() => window.states.at(-1) === "on", "listening again");
    return (await page.run(() => window.states)).join(", ");
  });

  await step("a page whose program crashed is opened again", async () => {
    o.page.send("Page.crash").catch(() => {}); // never answers
    const page = await connect(o.port, { after: o.page });
    await page.until(() => document.querySelectorAll("ul.cards a").length === 29, "the catalog");
    await page.open("/studio/audio-dunes");
    await page.click("Microphone");
    await page.until(() => [...document.querySelectorAll("dd")].some((dd) => dd.textContent.trim() === "open"), "listening");
    page.close();
  });

  await step("the app is still running", async () => {
    if (o.ended()) throw new Error(o.ended());
  });
});
await withApp("signal", (o) => checkSignal({ ...o, step }));

console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : "\nEverything passed.");
process.exit(report.failed.length ? 1 : 0);
