// Installs the Android app (Debug build) in the emulator, starts it with a tone instead of the microphone, presses its
// buttons, and compares what it shows and saves:   node app/checks/android.mjs [the APK]
// It uses an emulator that runs, or starts the first one there is, without a window and without keeping anything in it,
// and stops only that one. Phones are left alone. The network is off meanwhile.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, sleep, until } from "./devtools.mjs";
import { findSdk } from "./sdk.mjs";
import { TONE, checkCrash, checkHiding, checkSignal, checkStudio, createReport, expect, watch } from "./studio.mjs";

const ID = "space.visualizationplayground.studio";
const apk = path.resolve(process.argv[2] ?? fileURLToPath(new URL(`../Maui/bin/Debug/net11.0-android/${ID}-Signed.apk`, import.meta.url)));
const FOLDER = `/sdcard/Android/data/${ID}/files/check`; // the app's own, for BH_FILES
const PLACE = "Visualization Playground"; // the folder that people see
const EMULATOR_PORT = 5580;

const windows = process.platform === "win32";
const sdk = findSdk();
if (!sdk || !existsSync(apk)) {
  console.error(sdk ? `The app has not been built: ${apk}\nRun: dotnet build app/Maui -f net11.0-android` : "There is no Android SDK. Set ANDROID_HOME.");
  process.exit(2);
}
const tool = (name) => path.join(sdk, windows ? `${name}.exe` : name);

const run = (args, options) => execFileSync(tool("platform-tools/adb"), args, { maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "pipe"], ...options });
let serial;
const adb = (...args) => run(["-s", serial, ...args]);
/** A command for the emulator's own shell, as one text. */
const shell = (command, options) => run(["-s", serial, "shell", command], options).toString().replaceAll("\r\n", "\n").trim();

/** An emulator that runs, or a new one. → how to stop it */
async function findEmulator() {
  const running = run(["devices"]).toString().match(/^(emulator-\d+)\s+device$/m)?.[1];
  if (running) {
    serial = running;
    return () => {};
  }
  const [name] = execFileSync(tool("emulator/emulator"), ["-list-avds"]).toString().split(/\r?\n/).filter((line) => /^[\w.-]+$/.test(line));
  if (!name) throw new Error("There is no emulator. Create one in Android Studio's device manager.");
  console.log(`starting the emulator ${name}`);
  serial = `emulator-${EMULATOR_PORT}`;
  const options = ["-read-only", "-no-window", "-no-audio", "-no-boot-anim", "-no-snapshot-save", "-gpu", process.env.CI ? "swiftshader" : "host"];
  const emulator = spawn(tool("emulator/emulator"), ["-avd", name, "-port", String(EMULATOR_PORT), ...options], { stdio: "ignore" });
  const stop = async () => {
    const ended = new Promise((resolve) => emulator.once("exit", resolve));
    if (emulator.exitCode === null) {
      adb("emu", "kill");
      await Promise.race([ended, sleep(15000)]);
    }
  };
  const booted = () => {
    if (emulator.exitCode !== null) throw new Error(`The emulator ended with ${emulator.exitCode}`);
    try {
      return shell("getprop sys.boot_completed") === "1";
    } catch {
      return false; // not there yet
    }
  };
  await until(booted, "the start of the emulator", { within: 180000, every: 1000 });
  return stop;
}

const ports = [];

/** Starts the app from the beginning. `extras`: the variables of the check mode. */
async function start(extras) {
  shell(`am force-stop ${ID}`);
  const from = Date.now();
  shell(`am start -n ${ID}/${ID}.MainActivity ${Object.entries(extras).map(([name, value]) => `-e ${name} ${value}`).join(" ")}`);
  const pid = await until(() => shell(`pidof ${ID} || true`), "the app's process");
  const port = Number(adb("forward", "tcp:0", `localabstract:webview_devtools_remote_${pid}`).toString());
  ports.push(port);
  const page = await connect(port, { within: 60000 });
  return { page, port, pid, seen: watch(page), startedAfter: Date.now() - from };
}

const inFront = () => shell("dumpsys activity activities | grep -m1 topResumedActivity || true").includes(ID);
const press = (key) => shell(`input keyevent ${key}`);

/** The longest time without a new picture, in seconds. Android counts the missed ones, 60 a second. */
const longestStandstill = (pid) =>
  Math.max(0, ...[...shell(`logcat -d ${pid ? `--pid=${pid}` : ""} -s Choreographer || true`).matchAll(/Skipped (\d+) frames/g)].map((m) => Number(m[1]))) / 60;

/** What Android's list of shared files knows about the app's folder. */
const shared = (kind) =>
  shell(`content query --uri content://media/external/${kind} --projection _id:_display_name:relative_path:is_pending:_size --where "relative_path like '%${PLACE}/'"`)
    .split("\n")
    .flatMap((row) => {
      const found = row.match(/_id=(\d+), _display_name=(.*), relative_path=(.*), is_pending=(\d), _size=(\d+)/);
      return found ? [{ id: found[1], name: found[2], place: found[3], pending: found[4] === "1", size: Number(found[5]) }] : [];
    });

const KINDS = ["images/media", "downloads"];

async function checkBack({ page, step }) {
  const path = () => page.run(() => location.pathname);
  await step("Back closes full screen, a dialog and the settings panel, then goes back, then leaves", async () => {
    await page.open("/studio");
    await page.until(() => document.querySelector("a[href='/studio/julia']"), "the catalog");
    await page.run(() => document.querySelector("a[href='/studio/julia']").click());
    await page.until(() => location.pathname === "/studio/julia" && document.querySelector(".canvas-wrap canvas"), "the Julia set");
    await sleep(500);

    await page.click("Full screen");
    await page.until(() => document.querySelector(".app-fullscreen"), "full screen");
    press("BACK");
    await page.until(() => !document.querySelector(".app-fullscreen"), "the end of full screen");

    await page.click("Save");
    await page.until(() => document.querySelector("dialog[open]"), "the dialog");
    press("BACK");
    // The first one may close only the keyboard
    await page.until(() => !document.querySelector("dialog[open]"), "the end of the dialog", { within: 2000 }).catch(() => press("BACK"));
    await page.until(() => !document.querySelector("dialog[open]"), "the end of the dialog");

    await page.run(() => document.querySelector(".sheet-btn").click());
    await page.until(() => document.querySelector('.settings-sheet[data-open="true"]'), "the settings panel");
    press("BACK");
    await page.until(() => !document.querySelector('.settings-sheet[data-open="true"]'), "the end of the settings panel");
    expect((await path()) === "/studio/julia", "it went back too early");

    press("BACK");
    await page.until(() => location.pathname === "/studio", "the catalog");
    expect(inFront(), "the app left too early");
  });
}

/** With the phone's own folders, which BH_FILES replaces otherwise. */
async function checkSharedFolders({ page, step }) {
  await step("files are in the phone's shared folders", async () => {
    const save = async (button, kind) => {
      const before = shared(kind).length;
      await page.click(button);
      await until(() => shared(kind).filter((f) => !f.pending).length > before, `a file after "${button}"`, { every: 300 });
      await page.until((place) => document.body.innerText.includes(`/${place}`), 'the message "Saved to …"', undefined, PLACE);
    };
    await page.open("/studio/julia");
    await sleep(1000);
    await save("Download image", "images/media");
    await save("Export settings", "downloads");
    await save("Export settings", "downloads");
    const files = [...shared("images/media"), ...shared("downloads")];
    const named = (pattern) => files.some((f) => pattern.test(`${f.place}${f.name}`) && f.size > 100);
    const list = files.map((f) => `${f.place}${f.name}`).join(", ");
    expect(named(/^Pictures\/Visualization Playground\/julia-.*\.png$/), `no picture: ${list}`);
    expect(named(/^Download\/Visualization Playground\/julia-set\.vizstudio\.json$/), `no settings: ${list}`);
    expect(named(/^Download\/Visualization Playground\/julia-set.*\(2\)\.json$|^Download\/Visualization Playground\/julia-set \(2\)\.vizstudio\.json$/), `no second settings file: ${list}`);
    return list;
  });
}

const report = createReport();
const { step } = report;
console.log(apk);
const stop = await findEmulator();
let hadApp = true;
let flightMode = true;
let had = null; // the files of an app that was there before
try {
  hadApp = shell(`pm list packages ${ID}`).includes(ID);
  flightMode = shell("settings get global airplane_mode_on") === "1";
  had = new Set(KINDS.flatMap((kind) => shared(kind).map((f) => f.id)));
  shell("cmd connectivity airplane-mode enable; logcat -c");
  adb("install", "-r", "-g", apk);
  console.log(`  Android ${shell("getprop ro.build.version.release")}, ${shell("dumpsys webviewupdate | grep -m1 -o 'webview, [0-9.]*' || true")}`);

  const o = await start({ BH_TONE: TONE, BH_FILES: FOLDER });
  console.log(`  the page answers after ${(o.startedAfter / 1000).toFixed(1)} s`);
  const files = {
    list: () => shell(`ls ${FOLDER} 2>/dev/null || true`).split("\n").filter((name) => name && !name.endsWith(".part")),
    read: (name) => adb("exec-out", `cat '${FOLDER}/${name}'`),
    write: (name, text) => shell(`cat > '${FOLDER}/${name}'`, { input: text }),
  };
  await checkStudio({ ...o, step, files });
  await checkBack({ ...o, step });
  await checkHiding({ ...o, step, hide: () => press("HOME"), show: () => shell(`am start -n ${ID}/${ID}.MainActivity`) });
  await step("Back on the first page puts the app away, and it is still there afterwards", async () => {
    await o.page.open("/studio");
    await o.page.run(() => (window.kept = true));
    for (let i = 0; i < 40 && inFront(); i++) {
      press("BACK"); // through the pages that the check has opened
      await sleep(300);
    }
    expect(!inFront(), "the app is still in front");
    shell(`am start -n ${ID}/${ID}.MainActivity`);
    await until(inFront, "the app in front again");
    expect(shell(`pidof ${ID} || true`) === o.pid, "the app was started again");
  });
  await step("a window that Android builds again leaves no page behind", async () => {
    const pages = async () => (await (await fetch(`http://127.0.0.1:${o.port}/json`)).json()).filter((t) => t.type === "page").map((t) => t.id);
    const size = shell("settings get system font_scale");
    shell("settings put system font_scale 1.15"); // Android then makes new windows
    try {
      await until(async () => !(await pages()).includes(o.page.id) && (await pages()).length === 1, "one new page in place of the old one", { within: 20000 });
    } finally {
      shell(size === "null" ? "settings delete system font_scale" : `settings put system font_scale ${size}`);
    }
    await until(async () => (await pages()).length === 1, "one page", { within: 20000 });
    await sleep(2000); // the second new window
    o.page = await connect(o.port);
  });
  await checkCrash({ ...o, step });
  await step("the app is still running", async () => {
    expect(shell(`pidof ${ID} || true`) === o.pid, "it ended meanwhile");
    return `its window stood still for ${longestStandstill(o.pid).toFixed(1)} s at most`;
  });
  o.page.close();

  const second = await start({ BH_TONE: "signal" });
  await checkSignal({ ...second, step });
  await checkSharedFolders({ ...second, step });
  second.page.close();
} catch (error) {
  report.failed.push("the check itself");
  console.log(`  FAIL  ${error.stderr?.toString().trim() || error.message}`);
} finally {
  // An emulator that was running gets back what it had
  try {
    const all = longestStandstill();
    if (report.failed.length && all > 5) console.log(`  Android itself stood still for ${all.toFixed(0)} s: the emulator's graphics hung. Start the emulator again and repeat the check.`);
    for (const port of ports) adb("forward", "--remove", `tcp:${port}`);
    shell(`am force-stop ${ID}`);
    for (const kind of had ? KINDS : []) {
      for (const { id } of shared(kind)) if (!had.has(id)) shell(`content delete --uri content://media/external/${kind}/${id}`);
    }
    if (!hadApp) adb("uninstall", ID);
    if (!flightMode) shell("cmd connectivity airplane-mode disable");
  } catch (error) {
    console.log(`  the emulator was not put back completely: ${error.message}`);
  }
  await stop();
}

console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : "\nEverything passed.");
process.exit(report.failed.length ? 1 : 0);
