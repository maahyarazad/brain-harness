// The list of assets the first screen needs, written to dist/boot-assets.json. The server
// (server/Site/PageBuilder.cs) puts it into every page it sends, so the loading screen
// (server/public/boot/) can show real progress. Built from the bundle: the entry
// chunk and its static imports, the studio page chunk, Random, which the Studio opens with, their
// CSS, the logo, and the pictures of the visualizations with sound from public/. The Library, the
// Wiki, every visualization that Random shows and the Playground load on demand and are not listed.
import { statSync } from "node:fs";
import path from "node:path";

const byteLength = (src) => (typeof src === "string" ? Buffer.byteLength(src) : src.byteLength);

export function collectBootAssets(bundle, { publicFiles = [] } = {}) {
  const out = new Map();
  const add = (url, size) => out.has(url) || out.set(url, { url, size });
  const entry = Object.values(bundle).find((o) => o.type === "chunk" && o.isEntry);
  const seen = new Set();

  function addChunk(chunk) {
    if (!chunk || seen.has(chunk.fileName)) return;
    seen.add(chunk.fileName);
    add("/" + chunk.fileName, byteLength(chunk.code));
    for (const css of chunk.viteMetadata?.importedCss ?? []) {
      const asset = bundle[css];
      if (asset) add("/" + css, byteLength(asset.source));
    }
    for (const name of chunk.imports ?? []) addChunk(bundle[name]);
  }

  addChunk(entry);
  for (const file of ["/StudioPage.jsx", "/visualizations/random/index.js"]) {
    addChunk(Object.values(bundle).find((o) => o.type === "chunk" && o.facadeModuleId?.replaceAll("\\", "/").endsWith(file)));
  }
  for (const f of publicFiles) add(f.url, f.size);
  return [...out.values()];
}

/** /logo.png and the pictures of `ids` from public/, with their sizes. */
export function listPublicFiles(publicDir, ids) {
  const files = [];
  const add = (url, file) => {
    try {
      files.push({ url, size: statSync(file).size });
    } catch {
      /* not there: leave it out */
    }
  };
  add("/logo.png", path.join(publicDir, "logo.png"));
  for (const id of ids) add(`/thumbs/${id}.webp`, path.join(publicDir, "thumbs", `${id}.webp`));
  return files;
}

/** The file the server reads to put the list into every page. */
export const BOOT_ASSETS_FILE = "boot-assets.json";

export function bootAssets() {
  let publicDir;
  return {
    name: "boot-assets",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    async generateBundle(_options, bundle) {
      // Loaded when it runs, not imported, for the reason given in openGraph.js.
      const { STUDIO } = await import(/* @vite-ignore */ new URL("../src/studio/catalog.js", import.meta.url).href);
      const list = collectBootAssets(bundle, { publicFiles: listPublicFiles(publicDir, STUDIO.map((e) => e.id)) });
      this.emitFile({ type: "asset", fileName: BOOT_ASSETS_FILE, source: JSON.stringify(list) });
    },
  };
}
