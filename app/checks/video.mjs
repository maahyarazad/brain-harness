// Records videos in the app and looks at the files (Debug build):
//   node app/checks/video.mjs windows|android [the program or the APK] [--minute]
// It records 10 seconds of the kaleidoscope and plays the saved file, saves a file of 60 MB, and cancels in the middle.
// --minute: also a recording up to the 60-second limit. On Windows the files go into a folder of the check. In the
// emulator they go into its shared folder for videos, and are removed afterwards.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { sleep, until } from "./devtools.mjs";
import { PLACE, adb, findApk, shared, shell, start, withEmulator } from "./emulator.mjs";
import { TONE, createReport, expect } from "./studio.mjs";
import { findProgram, withApp } from "./windowsApp.mjs";

const SECONDS = 10;
const BIG = 60_000_000; // about 60 seconds of video (research R16)
const SAVED_WITHIN = 30_000; // SC-007
const WAIT = { within: 90_000 };
const SAVED = () => /Saved to /.test(document.querySelector(".share-msg")?.textContent ?? "");

/** Finished: until then it is "….part" on Windows, and ".pending-…" on Android. */
const isVideo = (name) => /^[^.].*\.(mp4|webm)$/.test(name);
const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

/** Keeps every message of the share menu, and the longest time without a new picture. */
function keepMessages() {
  window.said = [];
  window.longest = 0;
  let before = performance.now();
  const look = (now) => {
    window.longest = Math.max(window.longest, now - before);
    before = now;
    const text = document.querySelector(".share-msg")?.textContent;
    if (text && text !== window.said.at(-1)) window.said.push(text);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** From now on a recording gives `size` random bytes, and everything after it is the studio's and the app's own work. */
async function recordNoise(size) {
  const parts = [];
  for (let left = size; left > 0; left -= 65536) parts.push(crypto.getRandomValues(new Uint8Array(Math.min(left, 65536))));
  const noise = new Blob(parts);
  window.MediaRecorder = class {
    static isTypeSupported = (type) => type === "video/mp4";
    state = "inactive";
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable({ data: noise });
      this.onstop();
    }
  };
  const send = window.HybridWebView.SendRawMessage;
  window.HybridWebView.SendRawMessage = function (text) {
    const message = JSON.parse(text);
    if (message.t === "file.start") window.lastFile = message.id;
    if (message.t === "file.piece") window.slowPieces = (window.slowPieces ?? 0) + 1;
    return send.call(this, text);
  };
  const hash = await crypto.subtle.digest("SHA-256", await noise.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Plays a file in the page. → its length, size, and how light the picture is and how much it changes, and how many were shown. */
async function play(type) {
  const bytes = window.pieces.map((text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
  const video = document.body.appendChild(document.createElement("video"));
  video.style = "position: fixed; inset: 0; width: 100%; z-index: 9";
  video.muted = true;
  video.src = URL.createObjectURL(new Blob(bytes, { type }));
  const event = (name) =>
    new Promise((resolve, reject) => {
      video.addEventListener(name, resolve, { once: true });
      video.addEventListener("error", () => reject(new Error(`it cannot be played: ${video.error?.message}`)), { once: true });
    });
  await event("loadeddata");
  const told = video.duration; // may be missing in a recording
  const goTo = (time) => {
    const there = event("seeked");
    video.currentTime = time;
    return there;
  };
  await goTo(1e6);
  const length = video.currentTime;
  await goTo(0);

  // Small copies of two pictures while it plays: before that there may be none to read. More of them would slow it down
  const context = new OffscreenCanvas(64, 48).getContext("2d", { willReadFrequently: true });
  const picture = () =>
    new Promise((resolve) =>
      video.requestVideoFrameCallback(() => {
        context.drawImage(video, 0, 0, 64, 48);
        resolve([...context.getImageData(0, 0, 64, 48).data.filter((_, i) => i % 4 < 3)]);
      })
    );
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const shownBefore = video.getVideoPlaybackQuality().totalVideoFrames;
  const beginning = picture();
  await video.play();
  const first = await beginning;
  await wait(2000);
  const shown = video.getVideoPlaybackQuality().totalVideoFrames - shownBefore;
  const last = await picture();
  video.pause();
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
  return {
    told: String(told),
    length,
    width: video.videoWidth,
    height: video.videoHeight,
    shown,
    light: mean(last),
    change: mean(last.map((value, i) => Math.abs(value - first[i]))),
  };
}

/**
 * @param {{ page: object, step: Function, minute: boolean, quick: boolean,
 *   files: { list: () => string[], bytes: (name: string) => Buffer, sha256: (name: string) => string } }} o
 *   `list` has unfinished files, too. `quick`: large files go through window.AppFiles, not in messages.
 */
async function checkVideo({ page, step, files, minute, quick }) {
  const openKaleidoscope = async () => {
    await page.open("/studio/kaleidoscope-custom");
    // The graphics driver may need several seconds the first time
    await page.until(() => document.querySelector(".canvas-wrap canvas")?.width > 0 && !document.querySelector(".canvas-loading"), "the kaleidoscope", WAIT);
    await sleep(1500);
    await page.run(keepMessages);
  };
  const newFile = async (before) => {
    const made = (await files.list()).filter((name) => !before.includes(name));
    expect(made.length === 1 && isVideo(made[0]), `new files: ${made.join(", ") || "none"}`);
    return made[0];
  };
  /** Presses Stop and waits until the app says where the file is. → milliseconds */
  const stopAndSave = async () => {
    await page.click("Stop recording", { begins: true });
    const from = Date.now();
    await page.until(SAVED, 'the message "Saved to …"', WAIT);
    return Date.now() - from;
  };

  /** Looks at a recording by itself, on a page where nothing else moves. */
  const look = async (name, canvas, seconds) => {
    const bytes = await files.bytes(name);
    const mp4 = bytes.subarray(4, 8).toString("latin1") === "ftyp";
    const webm = bytes.readUInt32BE(0) === 0x1a45dfa3;
    expect(name.endsWith(".mp4") ? mp4 : webm, `${name} begins with ${bytes.subarray(0, 12).toString("hex")}`);
    await page.open("/studio?view=mine");
    await page.run(() => void (window.pieces = []));
    const PIECE = 3 << 20;
    for (let i = 0; i < bytes.length; i += PIECE) await page.run((text) => void window.pieces.push(text), bytes.subarray(i, i + PIECE).toString("base64"));
    const seen = await page.run(play, mp4 ? "video/mp4" : "video/webm");
    expect(Math.abs(seen.length - seconds) < 1, `it is ${seen.length.toFixed(1)} s long`);
    // The encoder may leave out one row or column of an odd size
    expect(Math.abs(seen.width - canvas.width) < 2 && Math.abs(seen.height - canvas.height) < 2, `it is ${seen.width} × ${seen.height}, the picture ${canvas.width} × ${canvas.height}`);
    expect(seen.light > 5 && seen.change > 1, `the picture is dark or stands still: ${JSON.stringify(seen)}`);
    expect(seen.shown > 20, `only ${seen.shown} pictures in 2 s`);
    return `${name}, ${mb(bytes.length)}, ${seen.length.toFixed(1)} s long (the file says ${seen.told}), ${seen.width} × ${seen.height}, ${seen.shown} pictures in 2 s`;
  };
  const canvasSize = () =>
    page.run(() => {
      const { width, height } = document.querySelector(".canvas-wrap canvas");
      return { width, height };
    });

  await step(`${SECONDS} seconds of the kaleidoscope`, async () => {
    await openKaleidoscope();
    const before = await files.list();
    await page.click("Record video");
    await page.until((n) => document.querySelector(".recording")?.textContent.includes(`0:${n}`), `${SECONDS} seconds`, WAIT, SECONDS);
    const canvas = await canvasSize();
    const took = await stopAndSave();
    return `${await look(await newFile(before), canvas, SECONDS)}; saved in ${(took / 1000).toFixed(1)} s`;
  });

  if (minute) {
    await step("a recording up to the limit", async () => {
      await openKaleidoscope();
      const before = await files.list();
      await page.click("Record video");
      await page.until(() => /60-second limit/.test(document.querySelector(".share-msg")?.textContent ?? ""), "the limit", WAIT);
      const from = Date.now();
      const canvas = await canvasSize();
      await page.until(SAVED, 'the message "Saved to …"', WAIT);
      const took = Date.now() - from;
      const said = await page.run(() => window.said);
      expect(took < SAVED_WITHIN, `saving took ${took} ms`);
      return `${await look(await newFile(before), canvas, 60)}; saved in ${(took / 1000).toFixed(1)} s; ${said.join(" | ")}`;
    });
  }

  await step(`a file of ${mb(BIG)} arrives unchanged`, async () => {
    await openKaleidoscope();
    const before = await files.list();
    const right = await page.run(recordNoise, BIG);
    await page.click("Record video");
    await page.run(() => void (window.longest = 0));
    const took = await stopAndSave();
    const { said, longest, slowPieces } = await page.run(() => ({ said: window.said, longest: window.longest, slowPieces: window.slowPieces ?? 0 }));
    const name = await newFile(before);
    const hash = await files.sha256(name);
    expect(hash === right, `${name} has another SHA-256`);
    expect(said.filter((text) => /^Saving… \d+%$/.test(text)).length >= 5, `the progress was not shown: ${said.join(" | ")}`);
    expect(took < SAVED_WITHIN, `saving took ${took} ms`);
    expect((slowPieces === 0) === quick, `${slowPieces} pieces came in messages`);
    return `saved in ${(took / 1000).toFixed(1)} s, ${(BIG / 1000 / took).toFixed(1)} MB/s; the longest time without a new picture: ${longest.toFixed(0)} ms`;
  });

  /** Begins to save the large file, and calls `end` in the middle. */
  const inTheMiddle = async (end) => {
    await openKaleidoscope();
    const before = await files.list();
    await page.run(recordNoise, BIG);
    await page.click("Record video");
    await page.click("Stop recording", { begins: true });
    await page.until(() => /Saving… [1-9]0%/.test(document.querySelector(".share-msg")?.textContent ?? ""), "the progress", WAIT);
    const during = (await files.list()).filter((name) => !before.includes(name));
    expect(during.length === 1 && !isVideo(during[0]), `while it is saved there is ${during.join(", ") || "nothing"}`);
    await end();
    await until(async () => String(await files.list()) === String(before), "the end of the unfinished file");
    await sleep(500);
    expect(String(await files.list()) === String(before), "a file came afterwards");
    return `${during[0]} is gone`;
  };
  await step("cancelling in the middle leaves no file", () =>
    inTheMiddle(async () => {
      await page.run(() => void window.HybridWebView.SendRawMessage(JSON.stringify({ t: "file.cancel", id: window.lastFile })));
      await page.until(() => /Not saved: it was cancelled/.test(document.querySelector(".share-msg")?.textContent ?? ""), "the message");
    })
  );
  await step("another page in the middle leaves no file", () => inTheMiddle(() => page.open("/studio")));

  await step("leaving the visualization while recording leaves no file", async () => {
    await openKaleidoscope();
    const before = await files.list();
    await page.click("Record video");
    await page.until(() => document.querySelector(".recording")?.textContent.includes("0:02"), "2 seconds", WAIT);
    await page.run(() => document.querySelector(".studio-nav a[href='/library']").click());
    await page.until(() => location.pathname === "/library", "the Library");
    await sleep(2000);
    expect(String(await files.list()) === String(before), "there is a file");
  });
}

const [system, ...rest] = process.argv.slice(2);
const minute = rest.includes("--minute");
const named = rest.find((text) => !text.startsWith("--"));
const report = createReport();
const { step } = report;

if (system === "windows") {
  const program = findProgram(named);
  console.log(program);
  await withApp(program, TONE, async ({ page, folder }) => {
    const files = {
      list: () => readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort(),
      bytes: (name) => readFileSync(path.join(folder, name)),
      sha256: (name) => createHash("sha256").update(readFileSync(path.join(folder, name))).digest("hex"),
    };
    await checkVideo({ page, step, files, minute, quick: false });
  });
} else if (system === "android") {
  const apk = findApk(named);
  console.log(apk);
  await withEmulator(apk, report, async () => {
    const { page } = await start({ BH_TONE: TONE });
    const folder = `/sdcard/Movies/${PLACE}`;
    const files = {
      list: () => shell(`ls -A '${folder}' 2>/dev/null || true`).split("\n").filter(Boolean).sort(),
      bytes: (name) => adb("exec-out", `cat '${folder}/${name}'`),
      sha256: (name) => shell(`sha256sum '${folder}/${name}'`).split(" ")[0],
    };
    await checkVideo({ page, step, files, minute, quick: true });
    await step("the videos are in the phone's gallery", async () => {
      const videos = shared("video/media");
      expect(videos.length >= 2 && videos.every((f) => !f.pending && f.place === `Movies/${PLACE}/` && f.size > 100_000), JSON.stringify(videos));
      return videos.map((f) => `${f.place}${f.name}`).join(", ");
    });
    page.close();
  });
} else {
  console.error("node app/checks/video.mjs windows|android [the program or the APK] [--minute]");
  process.exit(2);
}

console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : "\nEverything passed.");
process.exit(report.failed.length ? 1 : 0);
