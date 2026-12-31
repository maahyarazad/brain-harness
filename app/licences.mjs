// Writes app/licences.txt, the licences of everything that is in the two packages, from the packages on this computer:
//   node app/licences.mjs           writes it (after an update of a library)
//   node app/licences.mjs --check   only says whether it still fits
// It writes app/licence.fftw.txt too, which lies beside fftw3f.dll in the Windows packages as FFTW-LICENCE.txt.
// Both take another build's project.assets.json as well, which says what the apps are built with.
// First build both apps once, so that the packages are there. The studio's build puts the text into the apps
// (web-client/build/appBuild.js), and app/pack.ps1 makes the check.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const RESULT = path.join(ROOT, "app/licences.txt");
const FFTW_RESULT = path.join(ROOT, "app/licence.fftw.txt");
const LINE = "=".repeat(100); // web-client/src/studio/components/Licences.jsx looks for these lines

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const stop = (text) => {
  console.error(text);
  process.exit(2);
};
const read = (file) => readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "");
const newest = (folder) => path.join(folder, readdirSync(folder).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1));

const assetsFile = path.resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) ?? path.join(ROOT, "app/Maui/obj/project.assets.json"));
if (!existsSync(assetsFile)) stop("First build the app once: dotnet build app/Maui -f net11.0-android");
const assets = JSON.parse(readFileSync(assetsFile, "utf8"));
const frameworks = Object.entries(assets.project.frameworks);
if (!frameworks.some(([name]) => name.includes("windows"))) stop("The list needs both apps: run this on Windows.");

/** Every NuGet package that one of the apps is built with: name → { version, folder, systems }. */
const packages = new Map();
const caches = Object.keys(assets.packageFolders);
function add(name, version, system) {
  const folder = caches.map((cache) => path.join(cache, name.toLowerCase(), version.toLowerCase())).find(existsSync);
  const entry = packages.get(name) ?? { version, folder, systems: new Set() };
  packages.set(name, { ...entry, systems: entry.systems.add(system) });
}
for (const [framework, about] of frameworks) {
  const system = framework.includes("windows") ? "Windows" : "Android";
  for (const [key, library] of Object.entries(assets.targets[framework])) {
    if (library.type === "package") add(...key.split("/"), system);
  }
  for (const { name, version } of about.downloadDependencies ?? []) add(name, version.match(/[\d.]+/)[0], system);
}

const NOT_INSIDE = [
  // Tools that only build the app
  /^Microsoft\.NET\.ILLink\.Tasks$/, /^Microsoft\.NETCore\.App\.Crossgen2/, /^Microsoft\.Maui\.(Resizetizer|Controls\.Build\.Tasks)$/, /^Microsoft\.Windows\.SDK\.BuildTools/,
  // Downloaded with the others, but for programs of another kind, or for the emulator
  /^Microsoft\.(AspNetCore|WindowsDesktop)\.App\.Runtime/, /^Microsoft\.NETCore\.App\.Runtime\.android-x64$/,
];
const used = new Set();
/** The packages of one part, as lines, each package in one part only. */
function take(pattern) {
  const found = [...packages].filter(([name]) => pattern.test(name) && !used.has(name) && !NOT_INSIDE.some((p) => p.test(name)));
  if (!found.length) stop(`No package fits ${pattern}. Correct app/licences.mjs.`);
  found.forEach(([name]) => used.add(name));
  return found.map(([name, { version }]) => `  ${name} ${version}`).sort().join("\n");
}
const file = (name, inside) => read(path.join(packages.get(name).folder, inside));
const version = (name) => packages.get(name).version;

/** Texts that are the same are given once. */
const texts = (...all) => [...new Set(all)].join(`\n\n${"-".repeat(78)}\n\n`);

const parts = [];
const part = (title, systems, about, text) => parts.push(`${LINE}\n${title} (${systems})\n${LINE}\n\n${about.trim()}\n\n${text}`);

// FFTW: must stay the first part, because a build without FFTW leaves it out by its name
const fftwVersion = read(path.join(ROOT, "native/fftw/build.ps1")).match(/^\$version = '([\d.]+)'/m)[1];
const fftw = path.join(ROOT, `native/fftw/src/fftw-${fftwVersion}`);
if (!existsSync(fftw)) stop("First build FFTW: native/fftw/build.ps1 windows");
part(
  `FFTW ${fftwVersion}`,
  "Windows and Android",
  `Splits the sound into frequencies (fftw3f.dll, libfftw3f.so). Built from the unchanged source, which is here:
https://fftw.org/pub/fftw/fftw-${fftwVersion}.tar.gz
FFTW is free software under the GNU General Public License, version 2 or later.`,
  texts(read(path.join(fftw, "COPYRIGHT")).replace(/^\/\*\n?|^ \*\/?[ ]?/gm, "").trim(), read(path.join(fftw, "COPYING")))
);

// The words are those of FFTW's manual: https://fftw.org/fftw3_doc/License-and-Copyright.html
const fftwResult = `Visualization Playground uses FFTW ${fftwVersion} (fftw3f.dll) to split the sound into frequencies. It was built from the
unchanged source, which is here:
https://fftw.org/pub/fftw/fftw-${fftwVersion}.tar.gz

The licences of everything else in this app are in wwwroot/licences.txt, and in the app under "Licences".

${LINE}
FFTW: License and Copyright
${LINE}

FFTW is Copyright © 2003, 2007-11 Matteo Frigo, Copyright © 2003, 2007-11 Massachusetts Institute of Technology.

FFTW is free software; you can redistribute it and/or modify it under the terms of the GNU General Public License as
published by the Free Software Foundation; either version 2 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with this program; if not, write to the Free
Software Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA You can also find the GPL on the
GNU web site: http://www.gnu.org/licenses/gpl-2.0.html

In addition, we kindly ask you to acknowledge FFTW and its authors in any program or publication in which you use FFTW.
(You are not required to do so; it is up to your common sense to decide whether you want to comply with this request or
not.) For general publications, we suggest referencing: Matteo Frigo and Steven G. Johnson, “The design and
implementation of FFTW3,” Proc. IEEE 93 (2), 216–231 (2005).

Non-free versions of FFTW are available under terms different from those of the General Public License. (e.g. they do not
require you to accompany any object code using FFTW with the corresponding source code.) For these alternative terms you
must purchase a license from MIT’s Technology Licensing Office. Users interested in such a license should contact us
(fftw@fftw.org) for more information.

${LINE}

${read(path.join(fftw, "COPYING"))}
`;

const RUNTIME = "Microsoft.NETCore.App.Runtime.win-x64";
part(
  `.NET ${version(RUNTIME)}`,
  "Windows and Android",
  `The programming system, with its libraries. https://github.com/dotnet/runtime\n${take(/^Microsoft\.NETCore\.App\.Runtime\.|^Microsoft\.Extensions\.|^System\./)}`,
  texts(file(RUNTIME, "LICENSE.TXT"), file(RUNTIME, "THIRD-PARTY-NOTICES.TXT"))
);

const sdks = execFileSync("dotnet", ["--list-sdks"], { cwd: ROOT }).toString().match(/\[(.+)\]\s*$/)[1];
const androidPacks = path.join(sdks, "../packs/Microsoft.Android.Sdk.Windows");
if (!existsSync(androidPacks)) stop("The workload maui-android is not installed.");
const android = newest(androidPacks);
part(
  `.NET for Android ${path.basename(android)}`,
  "Android",
  "Connects .NET with Android. https://github.com/dotnet/android",
  texts(read(path.join(android, "LICENSE.TXT")), read(path.join(android, "THIRD-PARTY-NOTICES.TXT")))
);

part(
  `.NET MAUI ${version("Microsoft.Maui.Core")}`,
  "Windows and Android",
  `The app's window. https://github.com/dotnet/maui\n${take(/^Microsoft\.Maui\./)}`,
  texts(file("Microsoft.Maui.Core", "LICENSE.TXT"), file("Microsoft.Maui.Core", "THIRD-PARTY-NOTICES.TXT"))
);

const bindings = take(/^Xamarin\.|^GoogleGson$/);
const names = [...packages].filter(([name]) => /^Xamarin\.|^GoogleGson$/.test(name));
// The notices of all these packages hold the same Apache licence. Glide's holds one more
const apache = (name) => file(name, "THIRD-PARTY-NOTICES.txt").match(/^ +Apache License\n[^]*/m)?.[0];
for (const [name] of names) if (apache(name) !== apache("Xamarin.AndroidX.Core")) stop(`${name} has another licence. Correct app/licences.mjs.`);
part(
  "AndroidX, Material Components, Glide, Gson, Tink and Kotlin",
  "Android",
  `Libraries of the Android Open Source Project, Google, JetBrains and others, under the Apache License 2.0, Glide also under
the Simplified BSD License. The .NET packages around them are under the MIT License. https://github.com/dotnet/android-libraries
${bindings}`,
  texts(file("Xamarin.AndroidX.Core", "LICENSE.md"), file("Xamarin.Android.Glide", "THIRD-PARTY-NOTICES.txt"))
);

part(
  `Windows App SDK ${version("Microsoft.WindowsAppSDK")}`,
  "Windows",
  `Microsoft's library for windows and controls. https://github.com/microsoft/WindowsAppSDK
${take(/^Microsoft\.WindowsAppSDK|^Microsoft\.Windows\.AI\./)}`,
  texts(
    ...["", ".ML"].map((n) => file(`Microsoft.WindowsAppSDK${n}`, "license.txt")),
    file("Microsoft.Windows.AI.MachineLearning", "license.txt"),
    file("Microsoft.WindowsAppSDK", "NOTICE.txt"),
    file("Microsoft.WindowsAppSDK.WinUI", "NOTICE.txt"),
    file("Microsoft.Windows.AI.MachineLearning", "ThirdPartyNotices.txt")
  )
);

part(
  `WebView2 ${version("Microsoft.Web.WebView2")}`,
  "Windows",
  `Shows the studio's page in the window.\n${take(/^Microsoft\.Web\.WebView2$/)}`,
  texts(file("Microsoft.Web.WebView2", "LICENSE.txt"), file("Microsoft.Web.WebView2", "NOTICE.txt"))
);

part(
  "Windows SDK for .NET",
  "Windows",
  `Microsoft.Windows.SDK.NET.dll and WinRT.Runtime.dll, which connect .NET with Windows.
${take(/^Microsoft\.Windows\.SDK\.NET\.Ref$/)}
Its terms are Microsoft's for the Windows SDK: https://aka.ms/WinSDKLicenseURL`,
  "© Microsoft Corporation. All rights reserved."
);

part(
  `Win2D ${version("Microsoft.Graphics.Win2D")}`,
  "Windows",
  `Draws in two dimensions; .NET MAUI brings it. https://github.com/microsoft/Win2D
${take(/^Microsoft\.Graphics\.Win2D$/)}
The package names a licence page that is no longer there. The project's source is under the MIT License:`,
  `Copyright (c) Microsoft Corporation. All rights reserved.\n\nMIT License\n\n${MIT}`
);

for (const [name, title, about, pattern] of [
  ["NAudio.Wasapi", "NAudio", "Reads the microphone. https://github.com/naudio/NAudio", /^NAudio\./],
  ["Microsoft.IO.RecyclableMemoryStream", "RecyclableMemoryStream", ".NET MAUI brings it. https://github.com/Microsoft/Microsoft.IO.RecyclableMemoryStream", /^Microsoft\.IO\.RecyclableMemoryStream$/],
]) {
  const spec = file(name, `${name.toLowerCase()}.nuspec`);
  if (!spec.includes('<license type="expression">MIT<')) stop(`${name} is no longer under the MIT licence. Correct app/licences.mjs.`);
  part(`${title} ${version(name)}`, "Windows", `${about}\n${take(pattern)}`, `The MIT License (MIT)\n\n${spec.match(/<copyright>([^<]+)/)[1]}\n\n${MIT}`);
}

// The studio's page
const modules = path.join(ROOT, "web-client/node_modules");
const about = (name) => JSON.parse(readFileSync(path.join(modules, name, "package.json"), "utf8"));
/** The libraries that end up in the page: what package.json names, and what those need. */
function needed(list, found = new Set()) {
  for (const name of list) {
    // Used only by React's build for Node
    if (name === "loose-envify" || found.has(name)) continue;
    found.add(name);
    needed(Object.keys(about(name).dependencies ?? {}), found);
  }
  return [...found];
}
const pageLibraries = needed(Object.keys(JSON.parse(readFileSync(path.join(ROOT, "web-client/package.json"), "utf8")).dependencies));
const groups = Map.groupBy(pageLibraries, (name) => read(path.join(modules, name, "LICENSE")));
for (const [licence, members] of groups) {
  const list = members.map((name) => `${name} ${about(name).version}`);
  part(list.join(", "), "Windows and Android", `Part of the studio's page. ${[...new Set(members.map((n) => `https://www.npmjs.com/package/${n}`))].join(" ")}`, licence);
}
part("Instrument Sans", "Windows and Android", "The studio's font. https://github.com/Instrument/instrument-sans", read(path.join(ROOT, "web-client/src/studio/fonts/OFL.txt")));

const forgotten = [...packages.keys()].filter((name) => !used.has(name) && !NOT_INSIDE.some((p) => p.test(name)));
if (forgotten.length) stop(`These packages have no part yet: ${forgotten.join(", ")}. Correct app/licences.mjs.`);
if (parts.some((text) => text.split("\n").filter((line) => line === LINE).length !== 2)) stop("A licence contains the line that separates the parts.");

const result = `Visualization Playground is made with the libraries below. Each part says what a library is for and which of the two apps
contains it, and then gives its licence.

${parts.join("\n\n")}
`;
if (process.argv.includes("--check")) {
  if (!existsSync(RESULT) || read(RESULT) !== result.trim()) stop("app/licences.txt no longer fits the libraries. Run: node app/licences.mjs");
  if (!existsSync(FFTW_RESULT) || read(FFTW_RESULT) !== fftwResult.trim()) stop("app/licence.fftw.txt no longer fits FFTW. Run: node app/licences.mjs");
  console.log(`app/licences.txt fits: ${parts.length} parts. app/licence.fftw.txt fits: FFTW ${fftwVersion}.`);
} else {
  writeFileSync(RESULT, result);
  writeFileSync(FFTW_RESULT, fftwResult);
  console.log(`app/licences.txt: ${parts.length} parts, ${(result.length / 1e6).toFixed(2)} million characters.`);
}
