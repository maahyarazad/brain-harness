// Starts the Windows app (Debug build) with a tone instead of the microphone, presses its buttons, and compares what it
// shows and saves:   node app/checks/windows.mjs
// The app's window is on the screen meanwhile, about a minute. It uses its own folder for files and for the web view, so
// nothing of the person's is touched, and stops only the app it started.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { sleep } from "./devtools.mjs";
import { TONE, checkCrash, checkHiding, checkSignal, checkStudio, createReport, expect } from "./studio.mjs";
import { findProgram, withApp } from "./windowsApp.mjs";

/** Minimises the window of the app, or brings it back, as Windows' own buttons do. */
function showWindow(app, command) {
  const script = `$w = Add-Type -PassThru -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c);'
    [void]$w::ShowWindow((Get-Process -Id ${app.pid}).MainWindowHandle, ${command})`;
  execFileSync(path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"), ["-NoProfile", "-Command", script]);
}

const report = createReport();
const { step } = report;
const program = findProgram(process.argv[2]);
console.log(program);

await withApp(program, TONE, async (o) => {
  console.log(`  the page answers after ${(o.startedAfter / 1000).toFixed(1)} s`);
  await step("all of the window is on the screen", async () => {
    const place = await o.page.run(() => ({ left: screenX - screen.availLeft, top: screenY - screen.availTop, right: screenX + outerWidth - screen.availLeft, bottom: screenY + outerHeight - screen.availTop, width: screen.availWidth, height: screen.availHeight }));
    expect(place.left >= 0 && place.top >= 0 && place.right <= place.width && place.bottom <= place.height, JSON.stringify(place));
    return `it ends ${place.height - place.bottom} above the lower edge`;
  });
  await checkStudio({ ...o, step });

  const SW_MINIMIZE = 6;
  const SW_RESTORE = 9;
  await checkHiding({ ...o, step, hide: () => showWindow(o.app, SW_MINIMIZE), show: () => showWindow(o.app, SW_RESTORE) });
  // It has been in full screen, and this was the first time since that it was minimised. Only then WinUI made it empty
  await step("the page fills the window when it comes back", async () => {
    await sleep(1000);
    // The page keeps its own size when the app gives it no room. Then only the outer size shows it
    const [width, height, outerWidth, outerHeight] = await o.page.run(() => [innerWidth, innerHeight, window.outerWidth, window.outerHeight]);
    expect(width > 300 && height > 300 && outerWidth >= width && outerHeight >= height, `the page is ${width} × ${height}, and its place ${outerWidth} × ${outerHeight}`);
    return `${outerWidth} × ${outerHeight}`;
  });
  await checkCrash({ ...o, step });

  await step("the app is still running", async () => {
    if (o.ended()) throw new Error(o.ended());
  });
});
await withApp(program, "signal", (o) => checkSignal({ ...o, step }));

console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : "\nEverything passed.");
process.exit(report.failed.length ? 1 : 0);
