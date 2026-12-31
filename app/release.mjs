// Collects the packages that the website offers under "Get the app", and their list, for copying to the server
// (docs/app.md § Releasing):
//   node app/release.mjs                the packages without FFTW from app/packages/, in the version of the project
//   node app/release.mjs --with-fftw    those with FFTW, after the decision about its licence
//   node app/release.mjs --check        downloads every file from the live website, and compares it
// It copies nothing to the server: it prints the commands that do. What is published already it asks the live website.
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { downloadAddress, LIST_ADDRESS } from "../web-client/src/studio/core/downloadAddress.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PROJECT = "app/Maui/BrainHarness.App.csproj";
const PACKAGES = "app/packages";
const FOLDER = `${PACKAGES}/website`;
const LIST = "downloads.json";

const SITE = "https://visualization-playground.space";
const SERVER = "ubuntu@13.63.233.210";
const ON_SERVER = "/var/www/brain-harness/downloads"; // deploy/nginx-brain-harness.conf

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

/** The list on the live website; empty when it has none yet. Anything unclear stops: the new list is made from this one. */
export async function publishedList(get = fetch) {
  const address = SITE + LIST_ADDRESS;
  let answer;
  try {
    answer = await get(address);
  } catch (error) {
    throw new Error(`${address} cannot be reached: ${error.cause?.message ?? error.message}`, { cause: error });
  }
  if (answer.status === 404) return [];
  if (!answer.ok) throw new Error(`${address} cannot be read: status ${answer.status}`);
  const list = await answer.json().catch(() => null);
  if (!Array.isArray(list)) throw new Error(`${address} is not a list of downloads.`);
  return list;
}

/** Puts the new packages and the whole list into the folder that is copied, without the packages of the last time. */
export function collect({ packages, folder, list, added }) {
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder)) if (name.startsWith(`${NAME}-`)) rmSync(path.join(folder, name));
  for (const { name } of added) copyFileSync(path.join(packages, name), path.join(folder, name));
  writeFileSync(path.join(folder, LIST), `${JSON.stringify(list, null, 2)}\n`);
}

/** What the owner runs. The list comes after the packages, so the website never names a file that is not there. */
export function copyCommands(added) {
  const key = '-i "<your-key.pem>"';
  const copy = (names) => `scp ${key} ${names.map((name) => `"${FOLDER}/${name}"`).join(" ")} ${SERVER}:${ON_SERVER}/`;
  return [
    `ssh ${key} ${SERVER} "mkdir -p ${ON_SERVER}"`,
    ...(added.length ? [copy(added.map((f) => f.name))] : []),
    copy([LIST]),
    // A file copied from Windows may be readable for its owner only, and nginx is another user
    `ssh ${key} ${SERVER} "chmod -R a+rX ${ON_SERVER}"`,
  ];
}

/** Downloads every file of the list. → what is wrong */
export async function check(list, get = fetch) {
  const problems = [];
  for (const file of list) {
    const answer = await get(SITE + downloadAddress(file));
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

async function main(args) {
  const unknown = args.filter((a) => !["--with-fftw", "--check"].includes(a));
  if (unknown.length) throw new Error(`Unknown: ${unknown.join(" ")}. Possible are --with-fftw and --check.`);
  const before = await publishedList();
  const collected = path.join(ROOT, FOLDER, LIST);

  if (args.includes("--check")) {
    if (existsSync(collected) && JSON.stringify(JSON.parse(readFileSync(collected, "utf8"))) !== JSON.stringify(before)) {
      throw new Error(`The website's list is not the one in ${FOLDER}/. Copy that one, or run this script without --check to make it again.`);
    }
    if (!before.length) return console.log("The website offers nothing yet.");
    const problems = await check(before);
    if (problems.length) throw new Error(problems.join("\n"));
    return console.log(`${before.length} files can be downloaded, and are the ones in the list.`);
  }

  const version = /<ApplicationDisplayVersion>([^<]+)</.exec(readFileSync(path.join(ROOT, PROJECT), "utf8"))?.[1];
  if (!version) throw new Error(`The version was not found in ${PROJECT}.`);
  const packages = path.join(ROOT, PACKAGES);
  const { list, added, missing } = await release({ packages, version, before, withFftw: args.includes("--with-fftw") });
  collect({ packages, folder: path.join(ROOT, FOLDER), list, added });

  console.log(`${FOLDER}/${LIST}:`);
  for (const f of list) console.log(`  ${f.name}, ${(f.bytes / 1e6).toFixed(0)} MB${added.includes(f) ? "" : " (published already)"}`);
  for (const m of missing) console.log(`  No ${m.system} ${m.kind}: ${m.why}.`);
  if (JSON.stringify(list) === JSON.stringify(before)) return console.log("\nThe website has exactly this already. There is nothing to copy.");
  console.log("\nNothing is public yet. These commands make it public, for everyone. Run them one after the other in the project's folder:\n");
  console.log(`${copyCommands(added).join("\n")}\n\nThen: node app/release.mjs --check`);
}

const started = process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url));
if (started) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
