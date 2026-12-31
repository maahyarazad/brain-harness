// Installs the Android app in an emulator for a check, and starts it. It uses an emulator that runs, or starts the first one
// there is, without a window and without keeping anything in it, and stops only that one. Phones are left alone.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, sleep, until } from "./devtools.mjs";
import { findSdk } from "./sdk.mjs";
import { watch } from "./studio.mjs";

export const ID = "space.visualizationplayground.studio";
export const PLACE = "Visualization Playground"; // the folder that people see
const EMULATOR_PORT = 5580;

const windows = process.platform === "win32";
const sdk = findSdk();

/** The package to check: the one named, or the Debug build. */
export function findApk(named) {
  const apk = path.resolve(named ?? fileURLToPath(new URL(`../Maui/bin/Debug/net11.0-android/${ID}-Signed.apk`, import.meta.url)));
  if (sdk && existsSync(apk)) return apk;
  console.error(sdk ? `The app has not been built: ${apk}\nRun: dotnet build app/Maui -f net11.0-android` : "There is no Android SDK. Set ANDROID_HOME.");
  process.exit(2);
}

const tool = (name) => path.join(sdk, windows ? `${name}.exe` : name);

const run = (args, options) => execFileSync(tool("platform-tools/adb"), args, { maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "pipe"], ...options });
let serial;
export const adb = (...args) => run(["-s", serial, ...args]);
/** A command for the emulator's own shell, as one text. */
export const shell = (command, options) => run(["-s", serial, "shell", command], options).toString().replaceAll("\r\n", "\n").trim();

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
export async function start(extras) {
  shell(`am force-stop ${ID}`);
  const from = Date.now();
  shell(`am start -n ${ID}/${ID}.MainActivity ${Object.entries(extras).map(([name, value]) => `-e ${name} ${value}`).join(" ")}`);
  const pid = await until(() => shell(`pidof ${ID} || true`), "the app's process");
  const port = Number(adb("forward", "tcp:0", `localabstract:webview_devtools_remote_${pid}`).toString());
  ports.push(port);
  const page = await connect(port, { within: 60000 });
  return { page, port, pid, seen: watch(page), startedAfter: Date.now() - from };
}

export const inFront = () => shell("dumpsys activity activities | grep -m1 topResumedActivity || true").includes(ID);
export const press = (key) => shell(`input keyevent ${key}`);

/** The longest time without a new picture, in seconds. Android counts the missed ones, 60 a second. */
export const longestStandstill = (pid) =>
  Math.max(0, ...[...shell(`logcat -d ${pid ? `--pid=${pid}` : ""} -s Choreographer || true`).matchAll(/Skipped (\d+) frames/g)].map((m) => Number(m[1]))) / 60;

/** What Android's list of shared files knows about the app's folder. */
export const shared = (kind) =>
  shell(`content query --uri content://media/external/${kind} --projection _id:_display_name:relative_path:is_pending:_size --where "relative_path like '%${PLACE}/'"`)
    .split("\n")
    .flatMap((row) => {
      const found = row.match(/_id=(\d+), _display_name=(.*), relative_path=(.*), is_pending=(\d), _size=(\d+)/);
      return found ? [{ id: found[1], name: found[2], place: found[3], pending: found[4] === "1", size: Number(found[5]) }] : [];
    });

const KINDS = ["images/media", "video/media", "downloads"];

/**
 * Installs the app in an emulator and runs `work`, with the network off. Afterwards an emulator that was running gets back
 * what it had, and one that was started here is stopped.
 */
export async function withEmulator(apk, report, work) {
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

    await work();
  } catch (error) {
    report.failed.push("the check itself");
    console.log(`  FAIL  ${error.stderr?.toString().trim() || error.message}`);
  } finally {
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
}
