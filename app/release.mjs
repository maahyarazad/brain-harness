// Writes the list of the packages that the website offers under "Get the app", web-client/src/studio/downloads.json
// (docs/app.md § Releasing):
//   node app/release.mjs                the packages without FFTW from app/packages/, in the version of the project
//   node app/release.mjs --with-fftw    those with FFTW, after the decision about its licence
//   node app/release.mjs --check        downloads every file of the list, and compares it
// It publishes nothing: it prints the command that does. What counts as published is the list of the last commit, so
// commit the list only when --check has passed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { downloadAddress, releaseTag } from "../web-client/src/studio/core/downloadAddress.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIST = "web-client/src/studio/downloads.json";
const PROJECT = "app/Maui/BrainHarness.App.csproj";
const PACKAGES = "app/packages";

const NAME = "VisualizationPlayground";
const FREE = "-without-fftw";

/** In the order of the page. `ending`: how app/pack.ps1 names the file after the version. */
const KINDS = [
  { system: "windows", kind: "installer", ending: "-windows-x64.msi" },
  { system: "windows", kind: "zip", ending: "-windows-x64.zip" },
  { system: "android", kind: "apk", ending: ".apk" },
  { system: "mac", kind: "dmg", ending: "-mac.dmg" },
];

/** Which of the files in app/packages/ are offered, and why one of a kind is missing. */
export function choose(names, version, withFftw) {
  const files = [];
  const missing = [];
  for (const { system, kind, ending } of KINDS) {
    const free = `${NAME}-${version}${FREE}${ending}`;
    const full = `${NAME}-${version}${ending}`;
    const [wanted, other] = withFftw ? [full, free] : [free, full];
    const forTests = wanted.replace(ending, `-test-key${ending}`);
    let why = `${PACKAGES}/ has none for version ${version}`;
    if (names.includes(wanted)) {
      files.push({ system, kind, version, name: wanted });
      continue;
    }
    if (names.includes(forTests)) why = "there is only one signed with the key for tests, which nobody could update";
    else if (names.includes(other)) {
      why = withFftw ? "there is only one without FFTW" : `there is only one with FFTW inside. Make one with app/pack.ps1 ${system} -WithoutFftw`;
    }
    missing.push({ system, kind, why });
  }
  return { files, missing };
}

/** Size and SHA-256 of a stream of bytes. */
async function measure(stream) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const part of stream) {
    hash.update(part);
    bytes += part.length;
  }
  return { bytes, sha256: hash.digest("hex") };
}

/**
 * The new list. A system for which there is a new package gets only that; the others keep what they had.
 * @param {{ packages: string, version: string, before: object[], withFftw: boolean }} o `before`: the published list
 * @returns {Promise<{ list: object[], added: object[], missing: object[] }>} `added`: what has to be published
 */
export async function release({ packages, version, before, withFftw }) {
  const { files, missing } = choose(readdirSync(packages), version, withFftw);
  if (!files.length) throw new Error(`There is no package to offer:\n${missing.map((m) => `  ${m.system} ${m.kind}: ${m.why}`).join("\n")}`);
  const found = [];
  for (const file of files) found.push({ ...file, ...(await measure(createReadStream(path.join(packages, file.name)))) });

  const known = new Map(before.map((f) => [f.name, f]));
  for (const f of found) {
    if (known.has(f.name) && known.get(f.name).sha256 !== f.sha256) {
      throw new Error(
        `${f.name} is published already, with other content. A published file never changes: raise ApplicationDisplayVersion and ApplicationVersion in ${PROJECT} and make the packages again, or take this file out of ${PACKAGES}/.`
      );
    }
  }
  const systems = new Set(found.map((f) => f.system));
  const all = [...before.filter((f) => !systems.has(f.system)), ...found];
  const list = KINDS.flatMap(({ system, kind }) => all.filter((f) => f.system === system && f.kind === kind));
  return { list, added: found.filter((f) => !known.has(f.name)), missing };
}

/** What the owner runs to publish `added`, or null when there is nothing new. */
export function publishCommand({ version, before, added, commit }) {
  if (!added.length) return null;
  const files = added.map((f) => `"${PACKAGES}/${f.name}"`).join(" ");
  if (before.some((f) => f.version === version)) return `gh release upload ${releaseTag(version)} ${files}`;
  return `gh release create ${releaseTag(version)} ${files} --target ${commit} --title "Visualization Playground ${version}" --notes "The apps. How to install them: https://visualization-playground.space/studio?view=apps"`;
}

/** Downloads every file of the list. → what is wrong */
export async function check(list, get = fetch) {
  const problems = [];
  for (const file of list) {
    const answer = await get(downloadAddress(file));
    if (!answer.ok) {
      problems.push(`${file.name} cannot be downloaded: status ${answer.status}`);
      continue;
    }
    const { bytes, sha256 } = await measure(answer.body);
    if (bytes !== file.bytes) problems.push(`${file.name} has ${bytes} bytes instead of ${file.bytes}`);
    else if (sha256 !== file.sha256) problems.push(`${file.name} has another SHA-256 than the list`);
  }
  return problems;
}

const git = (...args) => execFileSync("git", args, { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString();

/** The list of the last commit, or an empty one before the first. */
function publishedList() {
  let text;
  try {
    text = git("show", `HEAD:${LIST}`);
  } catch {
    return [];
  }
  return JSON.parse(text);
}

async function main(args) {
  const unknown = args.filter((a) => !["--with-fftw", "--check"].includes(a));
  if (unknown.length) throw new Error(`Unknown: ${unknown.join(" ")}. Possible are --with-fftw and --check.`);

  if (args.includes("--check")) {
    const list = JSON.parse(readFileSync(path.join(ROOT, LIST), "utf8"));
    if (!list.length) return console.log("The list is empty: the website offers nothing.");
    const problems = await check(list);
    if (problems.length) throw new Error(problems.join("\n"));
    return console.log(`${list.length} files can be downloaded, and are the ones in the list.`);
  }

  const version = /<ApplicationDisplayVersion>([^<]+)</.exec(readFileSync(path.join(ROOT, PROJECT), "utf8"))?.[1];
  if (!version) throw new Error(`The version was not found in ${PROJECT}.`);
  const before = publishedList();
  const { list, added, missing } = await release({ packages: path.join(ROOT, PACKAGES), version, before, withFftw: args.includes("--with-fftw") });
  writeFileSync(path.join(ROOT, LIST), `${JSON.stringify(list, null, 2)}\n`);

  console.log(`${LIST}:`);
  for (const f of list) console.log(`  ${f.name}, ${(f.bytes / 1e6).toFixed(0)} MB${added.includes(f) ? "" : " (published already)"}`);
  for (const m of missing) console.log(`  No ${m.system} ${m.kind}: ${m.why}.`);
  const command = publishCommand({ version, before, added, commit: git("rev-parse", "HEAD").trim() });
  if (!command) return console.log("\nNothing new to publish.");
  console.log(`\nNothing is public yet. This makes it public, for everyone. The commit must be the one the packages were made from, and pushed:\n\n${command}\n`);
  console.log("Then: node app/release.mjs --check. Only when that passes, commit the list and bring it to main.");
}

const started = process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url));
if (started) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
