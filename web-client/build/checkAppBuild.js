// Reads the finished app build and lists what must not be in it, or is missing
// (specs/008-csharp-maui/contracts/app-web-build.md § Checks on the finished build).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Texts of the website, in any capitalisation. The website's own build contains every one of them. */
export const FORBIDDEN = [
  "googletagmanager",
  "dataLayer",
  "this site",
  "this browser",
  "the browser",
  "your browser",
  "the tab",
  "audio analysis server",
  "site's server",
  "the server",
  "/api/chat",
  "get the app",
  "downloads.json",
];

const ADDRESSES = [/^https:\/\/visualization-playground\.space(\/|$)/, /^http:\/\/www\.w3\.org\//, /^https:\/\/reactjs\.org\/docs\/error-decoder\.html/];
const TEXT_FILES = /\.(html|js|css|json|svg|txt|map)$/;
const LICENCES = "licences.txt"; // other people's words, and full of addresses. The page shows it as text only

/** `folder`'s files, with forward slashes. */
function listFiles(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.relative(folder, path.join(f.parentPath, f.name)).replaceAll("\\", "/"));
}

/** What is wrong with one text file. */
export function checkText(name, text) {
  const problems = [];
  for (const phrase of FORBIDDEN) {
    // Whole words, so that "the tab" is not found in "the table"
    if (new RegExp(`(?<![a-z])${phrase}(?![a-z])`, "i").test(text)) problems.push(`${name} contains "${phrase}"`);
  }
  for (const address of new Set(text.match(/\b(?:https?|wss?):\/\/[^\s"'`<>\\)]+/g) ?? [])) {
    if (!ADDRESSES.some((allowed) => allowed.test(address))) problems.push(`${name} contains the address ${address}`);
  }
  return problems;
}

/**
 * @param {string} folder dist-app
 * @param {{ ids: string[], fonts: number }} expected the catalog's ids, and how many font files there are
 * @returns {string[]} problems
 */
export function checkAppBuild(folder, { ids, fonts }) {
  const files = listFiles(folder);
  const problems = files.filter((f) => TEXT_FILES.test(f) && f !== LICENCES).flatMap((f) => checkText(f, readFileSync(path.join(folder, f), "utf8")));
  for (const f of files) {
    if (f.startsWith("og/") || f === "boot-assets.json" || f.includes("capture.worklet")) problems.push(`${f} belongs to the website`);
  }
  for (const id of ids) if (!files.includes(`thumbs/${id}.webp`)) problems.push(`thumbs/${id}.webp is missing`);
  const found = files.filter((f) => /\.woff2?$/.test(f)).length;
  if (found < fonts) problems.push(`${fonts} fonts were expected, ${found} are there`);
  for (const f of ["index.html", LICENCES]) if (!files.includes(f)) problems.push(`${f} is missing`);
  return problems;
}
