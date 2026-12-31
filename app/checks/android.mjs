// Installs the Android app (Debug build) in the emulator, starts it with a tone instead of the microphone, presses its
// buttons, and compares what it shows and saves:   node app/checks/android.mjs [the APK]
// The network is off meanwhile. Which emulator, and what happens to it: emulator.mjs.
import { connect, sleep, until } from "./devtools.mjs";
import { ID, PLACE, adb, findApk, inFront, longestStandstill, press, shared, shell, start, withEmulator } from "./emulator.mjs";
import { TONE, checkCrash, checkHiding, checkSignal, checkStudio, createReport, expect } from "./studio.mjs";

const FOLDER = `/sdcard/Android/data/${ID}/files/check`; // the app's own, for BH_FILES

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
const apk = findApk(process.argv[2]);
console.log(apk);
await withEmulator(apk, report, async () => {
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
    const opened = await o.page.run(() => history.length); // Back goes through all the pages that the check has opened
    let presses = 0;
    for (; presses < opened + 10 && inFront(); presses++) {
      press("BACK");
      await sleep(300);
    }
    expect(!inFront(), `the app is still in front after ${presses} times Back, with ${opened} pages`);
    shell(`am start -n ${ID}/${ID}.MainActivity`);
    await until(inFront, "the app in front again");
    expect(shell(`pidof ${ID} || true`) === o.pid, "the app was started again");
    return `${presses} times Back, with ${opened} pages`;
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
});

console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : "\nEverything passed.");
process.exit(report.failed.length ? 1 : 0);
