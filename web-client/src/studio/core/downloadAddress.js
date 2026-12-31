// Where the packages of the apps are: in a folder of the website's own server, into which the owner copies them (docs/app.md
// § Releasing). Used by the section "Get the app" (components/Downloads.jsx) and by app/release.mjs, which runs in Node.
// Not in the apps. NO IMPORTS.

const FOLDER = "/downloads/";

/** The list of the files, written by app/release.mjs: specs/008-csharp-maui/data-model.md § 9. */
export const LIST_ADDRESS = `${FOLDER}downloads.json`;

/** @param {{ name: string }} file an entry of the list */
export const downloadAddress = ({ name }) => FOLDER + name;
