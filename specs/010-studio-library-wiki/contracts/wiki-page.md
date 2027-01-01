# Contract: A Wiki page

## 1. The file `web-client/src/studio/wiki/<id>.js`

```js
export default {
  idea: ["…", "…"],            // 1 to 4 paragraphs: what it is and how it works. The text of howItWorks goes in here
  look: "…",                   // one paragraph: what to look for in the picture
  tryThis: ["…", "…"],         // 2 to 5 things to do, each one sentence or two
  settings: { key: "…" },      // one text for each visible setting that is not in shared.js
  presets: { id: "…" },        // one text for each preset except "sweep"
  sound: {                     // only the seven
    idea: ["…"],               // 1 or 2 paragraphs
    moves: { bass: "…", mid: "…", treble: "…", quiet: "…" },
    settings: {}, presets: {}, // those of the sound version that the original does not have
  },
  controls: ["…"],            // every interactive one: how to play with it, in more detail than the entry's one line
};
```

- Plain text. No HTML, no Markdown. Formulas as in the texts of today (z² + c).
- `wiki/shared.js` has the texts for settings that many have: `palette`, `quality`, `seed`, `sweep`, `sweepSpeed`, `sensitivity`, `bass`, `mid`, `treble`, and the preset `sweep` (written from the module's `sweep`, so it names the settings that move).
- `wiki/shared.js` also has the part "Listening", which every page with sound shows.
- No links to other websites: the apps open nothing outside, and their build check refuses such addresses.
- Where the sound is analysed comes from `core/wording.js` (`SOUND_PATH`), which the apps replace by their own. No page writes "server" or "device" itself.
- `wiki/index.js` has `WIKI = [{ id, load }]`, 28 pages in the order of the catalog, the four of the Studio first.

## 2. The page

Title, picture, "Open in the Library" or "Open in the Studio"; The idea; What to look for; Try this; Controls (interactive ones, from the entry's `controls`); Listening (with sound); Settings as a list with name, limits, default and text, in the order of the panel; Presets; With sound (`id="sound"`, only the seven), with parts of its own in the same order: picture and "Open in the Studio", what it is, low, middle and bright sounds and silence, Settings, Presets, Listening.

- Names, limits, defaults and order come from the module, which the page loads without creating an instance. Before it is there, the texts show without them.
- Each preset and "Try this" stay text. Presets link to the visualization with the preset's settings, made with `encodeConfig`.
- One `<h2>` for the title, `<h3>` for the parts, `<h4>` inside "With sound". The browser's title is "<name> · Wiki · Visualization Playground".
- The link "How it works" keeps the viewer's settings in the browser's history, so the way back finds them.

## 3. Tests

1. Every id in `WIKI` has a file, and every entry of the catalog has a page (`wikiAddressOf`).
2. Each visible setting and each preset of all 35 has a text of at least 20 characters, from the page or from `shared.js`. No text is left over.
3. No page says "voice only", "Kaleidoscope custom", "server" or "on this device" by itself.
4. Opening one page loads one wiki file.
