// Checks the Windows installer against the zip, which windowsPackage.mjs has checked:
//   node app/checks/installer.mjs <the .msi> <the .zip>
// It is only unpacked; nothing is installed. app/pack.ps1 windows runs this.
//
//   … --install <an older .msi> [--no-start]
// installs the older one, updates it, starts the app and removes it again: app/pack.ps1 windows -TryInstall. It stops at
// once when the app is installed already. The folder with the person's saved visualizations must stay as it is.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { CARDS, createReport, expect } from "./studio.mjs";
import { withApp } from "./windowsApp.mjs";
import { contains, unzip } from "./zip.mjs";

const TITLE = "Visualization Playground";
const NAME = "VisualizationPlayground";
/** In the older installer only (app/pack.ps1): the update must remove it. */
const LEFT_OVER = "wwwroot/only-in-the-older-version.txt";
const SYSTEM = path.join(process.env.SystemRoot ?? "", "System32");
const LOCAL = process.env.LOCALAPPDATA ?? "";
const PLACE = path.join(LOCAL, "Programs", TITLE);
const SAVED = path.join(LOCAL, TITLE);

const args = process.argv.slice(2);
const older = args.includes("--install") ? args[args.indexOf("--install") + 1] : null;
const [msi, zip] = args.filter((a) => !a.startsWith("--") && a !== older);
if (!msi || !zip || (args.includes("--install") && !older)) {
  console.error("Which packages? app/pack.ps1 windows makes them.");
  process.exit(2);
}

const powershell = (script) => execFileSync(path.join(SYSTEM, "WindowsPowerShell/v1.0/powershell.exe"), ["-NoProfile", "-Command", `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`]).toString().trim();

const work = realpathSync.native(mkdtempSync(path.join(tmpdir(), "studio setup ü ")));

/** Runs Windows Installer without a window. → its exit code; 0 is good. */
function installer(command, what, more = "") {
  const log = path.join(work, "log.txt");
  const { status } = spawnSync(path.join(SYSTEM, "msiexec.exe"), [`${command} ${what.startsWith("{") ? what : `"${path.resolve(what)}"`} /qn /norestart /l*v "${log}" ${more}`], { windowsVerbatimArguments: true });
  return { status, why: () => readFileSync(log, "utf16le").split(/\r?\n/).filter((l) => /error \d|Return value 3|newer version/i.test(l)).slice(0, 5).join("\n        ") };
}

/** Every file below a folder, with "/" between its parts. */
const filesIn = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(folder, path.join(f.parentPath, f.name)).replaceAll("\\", "/"));

const wanted = new Map([...unzip(readFileSync(zip))].filter(([name]) => !name.endsWith("/")).map(([name, bytes]) => [name.slice(NAME.length + 1), bytes]));

function sameAsZip(folder) {
  const there = new Set(filesIn(folder));
  const missing = [...wanted.keys()].filter((name) => !there.has(name));
  const more = [...there].filter((name) => !wanted.has(name));
  const other = [...wanted].filter(([name, bytes]) => there.has(name) && !readFileSync(path.join(folder, name)).equals(bytes)).map(([name]) => name);
  const some = (names) => `${names.length} (${names.slice(0, 5).join(", ")})`;
  expect(!missing.length && !more.length && !other.length, `missing: ${some(missing)}; too many: ${some(more)}; different: ${some(other)}`);
  return `${there.size} files`;
}

/**
 * What "Installed apps" in Windows' settings shows, and for whom it is: "this user" or "everyone". Windows Installer has
 * to be asked for that: Windows keeps the list's entry among those for everyone in both cases.
 */
const installed = () =>
  JSON.parse(powershell(`$installer = New-Object -ComObject WindowsInstaller.Installer
    ConvertTo-Json -Compress @(foreach ($root in 'HKCU:', 'HKLM:') { Get-ItemProperty "$root\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*" -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -eq '${TITLE}' } | ForEach-Object {
        $assigned = $installer.GetType().InvokeMember('ProductInfo', 'GetProperty', $null, $installer, @($_.PSChildName, 'AssignmentType'))
        @{ code = $_.PSChildName; version = $_.DisplayVersion; whom = $(if ($assigned -eq '0') { 'this user' } else { 'everyone' }) } } })`) || "[]");

const shortcut = () => {
  const target = powershell(`$file = Join-Path ([Environment]::GetFolderPath('Programs')) '${TITLE}.lnk'
    if (Test-Path $file) { (New-Object -ComObject WScript.Shell).CreateShortcut($file).TargetPath + '|' + $file }`);
  return target ? { target: target.split("|")[0], file: target.split("|")[1] } : null;
};

/** Names, sizes, times: changes when anything in the folder does. */
const print = (folder) => {
  if (!existsSync(folder)) return "no folder";
  const hash = createHash("sha256");
  for (const name of filesIn(folder).sort()) {
    const { size, mtimeMs } = statSync(path.join(folder, name));
    hash.update(`${name}|${size}|${mtimeMs}\n`);
  }
  return hash.digest("hex");
};

const versionOf = (file) => path.basename(file).match(/\d+\.\d+\.\d+/)?.[0];

const report = createReport();
const { step } = report;
console.log(msi);

try {
  await step("the same files as in the zip", () => {
    const { status, why } = installer("/a", msi, `TARGETDIR="${path.join(work, "unpacked")}"`);
    expect(status === 0, `it cannot be unpacked (${status}): ${why()}`);
    const program = filesIn(path.join(work, "unpacked")).find((name) => name.endsWith(`/${NAME}.exe`));
    expect(program, "the program is missing");
    return sameAsZip(path.join(work, "unpacked", path.dirname(program)));
  });
  rmSync(path.join(work, "unpacked"), { recursive: true, force: true });

  await step("nothing of this computer inside", () => {
    expect(contains(readFileSync(msi), TITLE), "the app's name was not found, so nothing could be searched");
    expect(!contains(readFileSync(msi), homedir()), "it contains the name of a folder of this computer");
  });

  if (older && !report.failed.length) await tryInstall();
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

async function tryInstall() {
  const before = installed();
  if (before.length || existsSync(PLACE)) {
    await step("the app is not installed yet", () => expect(false, `it is (${before[0]?.version ?? PLACE}). Remove it first; this check removes what it installs`));
    return;
  }
  const saved = print(SAVED);
  try {
    await step("an older version installs, for this user only", () => {
      const { status, why } = installer("/i", older);
      expect(status === 0, `it ended with ${status}: ${why()}`);
      const now = installed();
      expect(now.length === 1 && now[0].whom === "this user" && now[0].version === versionOf(older), JSON.stringify(now));
      expect(existsSync(path.join(PLACE, LEFT_OVER)), `${LEFT_OVER} is missing`);
      return now[0].version;
    });

    await step("the new version takes its place", () => {
      const { status, why } = installer("/i", msi);
      expect(status === 0, `it ended with ${status}: ${why()}`);
      const now = installed();
      expect(now.length === 1 && now[0].whom === "this user" && now[0].version === versionOf(msi), JSON.stringify(now));
      return `${now[0].version}, ${sameAsZip(PLACE)}`;
    });

    await step("the older one is refused now", () => {
      expect(installer("/i", older).status !== 0, "it was installed over the newer one");
      expect(installed()[0]?.version === versionOf(msi), JSON.stringify(installed()));
      sameAsZip(PLACE);
    });

    await step("opening it a second time changes nothing", () => {
      const { status, why } = installer("/i", msi);
      expect(status === 0, `it ended with ${status}: ${why()}`);
      expect(installed().length === 1, JSON.stringify(installed()));
      return sameAsZip(PLACE);
    });

    const link = shortcut();
    await step("the Start menu has it", () => {
      expect(link?.target.toLowerCase() === path.join(PLACE, `${NAME}.exe`).toLowerCase(), JSON.stringify(link));
    });

    if (link && !args.includes("--no-start"))
      await withApp(link.target, "off", async ({ page, seen, startedAfter, ended }) => {
        await step("it starts from there", async () => {
          await page.until((cards) => document.querySelectorAll("ul.cards a[href^='/studio/']").length === cards, `the catalog with ${CARDS} cards`, {}, CARDS);
          await page.open("/studio/julia");
          await page.until(() => document.querySelector(".canvas-wrap canvas")?.width > 0 && !document.querySelector(".canvas-loading"), "the picture");
          expect(!seen.errors.length && !ended(), [...seen.errors, ended()].join("\n        "));
          return `the page answers after ${(startedAfter / 1000).toFixed(1)} s`;
        });
      });
  } finally {
    // Whatever happened: it was not there before, so nothing of it stays
    await step("it can be removed, and nothing of it stays", () => {
      const problems = installed().map(({ code }) => installer("/x", code)).filter(({ status }) => status !== 0).map(({ status, why }) => `it ended with ${status}: ${why()}`);
      if (installed().length) problems.push("it is still installed");
      if (existsSync(PLACE)) problems.push(`${PLACE} is still there: ${filesIn(PLACE).slice(0, 5).join(", ")}`);
      if (shortcut()) problems.push("the Start menu still has it");
      expect(!problems.length, problems.join("; "));
    });
    await step("what is saved in the studio is untouched", () => expect(print(SAVED) === saved, `${SAVED} has changed`));
  }
}

console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : `\nEverything passed: ${(statSync(msi).size / 1e6).toFixed(1)} MB.`);
process.exitCode = report.failed.length ? 1 : 0;
