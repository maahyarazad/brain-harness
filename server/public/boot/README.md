# Loading screen files (served at /boot/)

The server puts the loading screen into every page it sends (`server/Site/PageBuilder.cs`): a percentage of the
first screen's assets loaded, shown from the first byte until the app is ready.

- `index.js`: the entry; starts the loader with the asset list the page carries (`window.__BOOT_ASSETS__`).
- `loader.js`: updates the percentage and removes the screen when the app has loaded.
- `progress.js`: the progress arithmetic (no side effects, so it can be tested).

All three are plain browser JavaScript with no build step and no third-party code.
