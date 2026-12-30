// Reads a finished Android package and says what is wrong with it:
//   node app/checks/package.mjs [the APK] [--without-fftw]
// Needs the Android SDK with its build tools, and the NDK that FFTW was built with.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync, zstdDecompressSync } from "node:zlib";
import { findSdk } from "./sdk.mjs";
import { createReport, expect } from "./studio.mjs";

const ID = "space.visualizationplayground.studio";
const OWN = "VisualizationPlayground.dll"; // the app's own program inside the package
const PAGE_16_KB = 0x4000;
const ALLOWED = [
  "android.permission.RECORD_AUDIO",
  "android.permission.WRITE_EXTERNAL_STORAGE up to 28",
  `${ID}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`, // made by Android's own library, for this app only
];

const withFftw = !process.argv.includes("--without-fftw");
const apk = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? fileURLToPath(new URL(`../Maui/bin/Release/net11.0-android/${ID}-Signed.apk`, import.meta.url));
const sdk = findSdk();
if (!sdk || !existsSync(apk)) {
  console.error(sdk ? `There is no package: ${apk}\nRun: dotnet build app/Maui -f net11.0-android -c Release` : "There is no Android SDK. Set ANDROID_HOME.");
  process.exit(2);
}
const exe = process.platform === "win32" ? ".exe" : "";
const newest = (folder) => path.join(folder, readdirSync(folder).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1));
const buildTools = newest(path.join(sdk, "build-tools"));
const ndkTools = path.join(newest(path.join(newest(path.join(sdk, "ndk")), "toolchains/llvm/prebuilt")), "bin");
const run = (program, ...args) => execFileSync(program, args, { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }).toString();

/** The files in a zip, unpacked. */
function unzip(bytes) {
  const files = new Map();
  let end = bytes.length - 22;
  while (bytes.readUInt32LE(end) !== 0x06054b50) end--;
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left--) {
    const [method, size, nameLength, extraLength, commentLength] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 20), ...[28, 30, 32].map((o) => bytes.readUInt16LE(at + o))];
    const local = bytes.readUInt32LE(at + 42);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + size);
    files.set(bytes.toString("utf8", at + 46, at + 46 + nameLength), method === 0 ? data : inflateRawSync(data));
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

/** The C# programs, which .NET puts into one library: "XAZS", a number, the size, then the program packed with zstd. */
function programs(store) {
  const found = [];
  for (let at = store.indexOf("XAZS"); at >= 0; at = store.indexOf("XAZS", at + 12)) {
    const next = store.indexOf("XAZS", at + 12);
    found.push(zstdDecompressSync(store.subarray(at + 12, next < 0 ? undefined : next), { maxOutputLength: store.readUInt32LE(at + 8) }));
  }
  return found;
}

const contains = (bytes, text) => bytes.includes(text) || bytes.includes(Buffer.from(text, "utf16le"));

const report = createReport();
const { step } = report;
console.log(apk);
const files = unzip(readFileSync(apk));
const libraries = [...files.keys()].filter((name) => name.endsWith(".so"));

await step("it asks only for what the app needs", () => {
  const asked = [...run(path.join(buildTools, `aapt2${exe}`), "dump", "permissions", apk).matchAll(/^uses-permission: name='([^']+)'(?: maxSdkVersion='(\d+)')?/gm)].map(
    ([, name, last]) => (last ? `${name} up to ${last}` : name)
  );
  expect(asked.sort().join() === ALLOWED.toSorted().join(), `it asks for ${asked.join(", ")}`);
  return asked.length + " permissions, and no network";
});

await step("name, version and Android versions", () => {
  const about = run(path.join(buildTools, `aapt2${exe}`), "dump", "badging", apk);
  const value = (pattern) => about.match(pattern)?.[1];
  expect(value(/^package: name='([^']+)'/m) === ID, "another id");
  expect(!about.includes("application-debuggable"), "it can be debugged: this is not a Release build");
  expect(value(/^minSdkVersion:'(\d+)'/m) === "24", "it does not start with Android 7.0");
  expect(value(/^application-label:'([^']+)'/m) === "Visualization Playground", "another name");
  return `${value(/versionName='([^']+)'/)} (${value(/versionCode='([^']+)'/)}), Android API ${value(/^minSdkVersion:'(\d+)'/m)} to ${value(/^targetSdkVersion:'(\d+)'/m)}`;
});

await step("it is signed", () => {
  const signer = run("java", "-jar", path.join(buildTools, "lib/apksigner.jar"), "verify", "--print-certs", "--min-sdk-version", "24", apk);
  return signer.match(/certificate DN: (.*)/)?.[1].includes("Android Debug") ? "with the key for tests: only for this computer's own use" : "";
});

await step("only for 64-bit ARM phones", () => {
  const folders = [...new Set(libraries.map((name) => name.split("/")[1]))];
  expect(folders.join() === "arm64-v8a", `it is for ${folders.join(", ")}`);
});

await step(withFftw ? "FFTW is in it" : "FFTW is not in it", () => {
  expect(libraries.some((name) => name.endsWith("/libfftw3f.so")) === withFftw, withFftw ? "it is missing" : "it is there");
});

await step("ready for phones with 16 KB pages", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "studio-package-"));
  try {
    for (const name of libraries) {
      const file = path.join(folder, path.basename(name));
      writeFileSync(file, files.get(name));
      const parts = [...run(path.join(ndkTools, `llvm-readelf${exe}`), "--program-headers", "--wide", file).matchAll(/^\s*LOAD\s.*\s(0x[0-9a-f]+)\s*$/gm)].map(([, align]) => Number(align));
      expect(parts.length && parts.every((align) => align >= PAGE_16_KB), `${name} is aligned to ${Math.min(...parts)} bytes`);
    }
    run(path.join(buildTools, `zipalign${exe}`), "-c", "-P", "16", "4", apk);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return `${libraries.length} libraries`;
});

await step("no key and no check mode inside", () => {
  const store = files.get(libraries.find((name) => name.endsWith("/libassembly-store.so")));
  const inside = store ? programs(store) : [];
  // Proof that the search can see into the app's own program
  expect(inside.some((bytes) => contains(bytes, OWN) && contains(bytes, "media.config.jsonc")), "the app's own program was not found, so nothing could be searched");
  const all = [...files.values(), ...inside];
  for (const text of ["sk-ant-", "BH_TONE", "BH_FILES", "CheckMode"]) expect(!all.some((bytes) => contains(bytes, text)), `it contains ${text}`);
  return `${files.size} files and ${inside.length} programs searched`;
});

const size = readFileSync(apk).length / 1e6;
console.log(report.failed.length ? `\n${report.failed.length} failed: ${report.failed.join(", ")}` : `\nEverything passed: ${size.toFixed(1)} MB.`);
process.exit(report.failed.length ? 1 : 0);
