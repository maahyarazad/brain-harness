// Builds the studio for the Windows and Android apps (specs/008-csharp-maui/contracts/app-web-build.md): six modules
// are replaced by the app's versions, the page loses what only the website needs, and the licences are added.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkAppBuild } from "./checkAppBuild.js";

const SRC = fileURLToPath(new URL("../src/", import.meta.url)).replaceAll("\\", "/");

/** Website module → the app's version, both below src/. They export the same names (__tests__/app/swaps.test.js). */
export const SWAPS = {
  "studio/core/host.js": "app/host.js",
  "studio/core/wording.js": "app/wording.js",
  "studio/core/fullscreen.js": "app/fullscreen.js",
  "studio/audio/audioSession.js": "app/nativeSession.js",
  "studio/components/Downloads.jsx": "app/NoDownloads.jsx",
  "App.jsx": "app/NoPlayground.jsx",
};

export const CONTENT_POLICY =
  "default-src 'self'; script-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'";

const HEAD = `
    <meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}" />
    <script src="/_framework/hybridwebview.js"></script>`;

function replaceOnce(html, part, by) {
  const parts = html.split(part);
  if (parts.length !== 2) throw new Error(`index.html should contain ${part} exactly once`);
  return parts.join(by);
}

/** index.html without the website's title, tags and Google script, and with the app's entry. */
export function appPage(html) {
  const page = replaceOnce(html, "/src/main.jsx", "/src/app/main.jsx").replace(
    /<!--.*?-->\s*<!--og:start-->.*?<!--og:end-->/s,
    '<title>Visualization Playground</title>\n    <link rel="icon" type="image/png" href="/logo.png" />'
  );
  return page.replace(/[ \t]*<script async src="https:\/\/www\.googletagmanager\.com.*?<\/script>\s*<script>.*?<\/script>\s*/s, "");
}

/** Before every other tag in the head. In one step: two steps would end in the wrong order. */
export const withAppHead = (html) => replaceOnce(html, "<head>", `<head>${HEAD}`);

/** The catalog's ids and the fonts, which the finished build must contain. */
export function expectedFiles() {
  const catalog = readFileSync(`${SRC}studio/catalog.js`, "utf8");
  return {
    ids: [...catalog.matchAll(/\be\("([a-z0-9-]+)"/g)].map((m) => m[1]),
    fonts: readdirSync(`${SRC}studio/fonts`).filter((f) => /\.woff2?$/.test(f)).length,
  };
}

/** app/licences.txt for the app. FFTW's part is the first one; an app without FFTW leaves it out. */
export function appLicences(text, withFftw) {
  const whole = text.replaceAll("\r\n", "\n");
  if (withFftw) return whole;
  const without = whole.replace(/^={100}\nFFTW .+\n={100}\n[^]*?(?=^={100}\n)/m, "");
  if (without === whole || /fftw/i.test(without)) throw new Error("FFTW's part of app/licences.txt was not found.");
  return without;
}

export function appBuild() {
  const swaps = new Map(Object.entries(SWAPS).map(([from, to]) => [SRC + from, SRC + to]));
  let outDir;
  return [
    {
      name: "app-modules",
      enforce: "pre",
      async resolveId(source, importer, options) {
        const found = await this.resolve(source, importer, { ...options, skipSelf: true });
        return swaps.get(found?.id.replaceAll("\\", "/")) ?? found;
      },
      transformIndexHtml: { order: "pre", handler: appPage },
    },
    {
      name: "app-page",
      enforce: "post",
      transformIndexHtml: { order: "post", handler: withAppHead },
    },
    {
      name: "app-licences",
      generateBundle() {
        const text = readFileSync(`${SRC}../../app/licences.txt`, "utf8");
        this.emitFile({ type: "asset", fileName: "licences.txt", source: appLicences(text, process.env.VITE_USE_FFTW !== "false") });
      },
    },
    {
      name: "app-check",
      apply: "build",
      configResolved(config) {
        outDir = path.resolve(config.root, config.build.outDir);
      },
      closeBundle: {
        order: "post",
        sequential: true,
        handler(error) {
          if (error) return;
          const problems = checkAppBuild(outDir, expectedFiles());
          if (problems.length) throw new Error(`The app's build is not clean:\n  ${problems.join("\n  ")}`);
        },
      },
    },
  ];
}
