// Reads the finished Windows package, unpacks it into another folder and starts it there:
//   node app/checks/windowsPackage.mjs app/packages/VisualizationPlayground-1.0.0-windows-x64.zip [--without-fftw] [--no-start]
// The program is a real one: it knows no check mode and would open the microphone, so nothing that listens is pressed.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { sleep } from "./devtools.mjs";
import { CARDS, createReport, expect } from "./studio.mjs";
import { withApp } from "./windowsApp.mjs";
import { contains, unzip } from "./zip.mjs";

const NAME = "VisualizationPlayground";
const SYSTEM = path.join(process.env.SystemRoot ?? "", "System32");

const withFftw = !process.argv.includes("--without-fftw");
const zip = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!zip) {
  console.error("Which package? app/pack.ps1 windows makes one.");
  process.exit(2);
}
const powershell = (script) => execFileSync(path.join(SYSTEM, "WindowsPowerShell/v1.0/powershell.exe"), ["-NoProfile", "-Command", `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`]).toString().trim();

const report = createReport();
const { step } = report;
console.log(zip);
const bytes = readFileSync(zip);
const files = unzip(bytes);
const own = (name) => files.get(`${NAME}/${name}`);

await step("one folder with the program and everything it needs", () => {
  const outside = [...files.keys()].filter((name) => !name.startsWith(`${NAME}/`));
  expect(!outside.length, `outside the folder: ${outside.slice(0, 5).join(", ")}`);
  const needed = [`${NAME}.exe`, "coreclr.dll", "Microsoft.ui.xaml.dll", "media.config.jsonc", "wwwroot/index.html"];
  const missing = needed.filter((name) => !own(name));
  expect(!missing.length, `missing: ${missing.join(", ")}`);
  return `${files.size} files, ${([...files.values()].reduce((sum, b) => sum + b.length, 0) / 1e6).toFixed(0)} MB unpacked`;
});

await step(withFftw ? "FFTW is in it, with its licence" : "nothing of FFTW is in it", () => {
  expect(Boolean(own("fftw3f.dll")) === withFftw, withFftw ? "it is missing" : "it is there");
  const licences = own("wwwroot/licences.txt")?.toString();
  expect(licences?.includes(".NET MAUI"), "the licences are missing");
  expect(licences.includes("https://fftw.org/") === withFftw, "the licences do not fit");
  const beside = own("FFTW-LICENCE.txt")?.toString();
  expect(Boolean(beside) === withFftw, withFftw ? "FFTW-LICENCE.txt is missing" : "FFTW-LICENCE.txt is there");
  if (withFftw) {
    for (const text of ["FFTW is Copyright ©", "GNU GENERAL PUBLIC LICENSE", "END OF TERMS AND CONDITIONS"]) expect(beside.includes(text), `FFTW-LICENCE.txt does not say "${text}"`);
    return;
  }
  const page = [...files].filter(([name, b]) => name.includes("/wwwroot/") && /fftw/i.test(b.toString("latin1")));
  expect(!page.length, `the studio names it: ${page.map(([name]) => name).join(", ")}`);
});

await step("no key, no check mode and nothing of this computer inside", () => {
  // Proof that the search can see into the app's own program
  expect(contains(own(`${NAME}.dll`), "media.config.jsonc"), "the app's own program was not found, so nothing could be searched");
  const ownPrograms = [...files].filter(([name]) => /\/(BrainHarness\.[^/]+|VisualizationPlayground)\.(dll|exe)$/.test(name));
  for (const text of ["sk-ant-", "BH_TONE", "BH_FILES", "CheckMode", homedir()]) {
    // Microsoft's controls have a "CheckMode" too
    const found = (text === "CheckMode" ? ownPrograms : [...files]).find(([, b]) => contains(b, text));
    expect(!found, `${found?.[0]} contains ${text === homedir() ? "the name of a folder of this computer" : text}`);
  }
  expect(ownPrograms.length >= 4, `only ${ownPrograms.length} of the app's own programs were found`);
  const debug = [...files.keys()].filter((name) => /BrainHarness.*\.pdb$|VisualizationPlayground\.pdb$/.test(name));
  expect(!debug.length, `${debug.join(", ")} is there`);
});

if (!process.argv.includes("--no-start")) {
  // Not the folder it was built in, and with a name that programs often stumble over
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "studio paket ü ")));
  try {
    execFileSync(path.join(SYSTEM, "tar.exe"), ["-x", "-f", path.resolve(zip), "-C", folder]);
    // As on a computer without .NET: no program of a developer can be found
    const env = { PATH: `${SYSTEM};${process.env.SystemRoot}`, DOTNET_ROOT: path.join(folder, "none"), DOTNET_MULTILEVEL_LOOKUP: "0" };
    await withApp(path.join(folder, NAME, `${NAME}.exe`), "off", async ({ page, seen, app, startedAfter, ended }) => {
      await step("it starts from another folder", async () => {
        await page.until((cards) => document.querySelectorAll("ul.cards a[href^='/studio/']").length === cards, `the catalog with ${CARDS} cards`, {}, CARDS);
        return `the page answers after ${(startedAfter / 1000).toFixed(1)} s`;
      });

      await step("it uses nothing from elsewhere on this computer", () => {
        const modules = powershell(`(Get-Process -Id ${app.pid}).Modules | ForEach-Object FileName`).split(/\r?\n/);
        expect(modules.some((file) => file.toLowerCase() === path.join(folder, NAME, "coreclr.dll").toLowerCase()), "its own .NET is not in use");
        const allowed = [folder, process.env.SystemRoot, path.join(process.env["ProgramFiles(x86)"], "Microsoft\\EdgeWebView")].map((f) => f.toLowerCase());
        const strange = modules.filter((file) => !allowed.some((f) => file.toLowerCase().startsWith(f)));
        expect(!strange.length, strange.join(", "));
        return `${modules.length} libraries`;
      });

      await step("a visualization opens", async () => {
        await page.open("/studio/julia");
        await page.until(() => document.querySelector(".canvas-wrap canvas")?.width > 0 && !document.querySelector(".canvas-loading"), "the picture");
      });

      await step("Licences", async () => {
        await page.open("/studio");
        await page.click("Licences");
        await page.until(() => document.querySelector(".licences summary"), "the licences");
        const titles = await page.run(() => [...document.querySelectorAll(".licences summary")].map((e) => e.textContent));
        expect(/^FFTW /.test(titles[0]) === withFftw && titles.some((t) => t.startsWith(".NET MAUI")), titles.join(", "));
        return `${titles.length} parts`;
      });

      await step("no error, and nothing asked from outside", async () => {
        await sleep(300);
        expect(!seen.errors.length && !seen.outside.length, [...seen.errors, ...seen.outside].join("\n        "));
        if (ended()) throw new Error(ended());
      });
    }, env);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
}

console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : `\nEverything passed: ${(bytes.length / 1e6).toFixed(1)} MB.`);
process.exitCode = report.failed.length ? 1 : 0; // process.exit() once left Node waiting for ever
