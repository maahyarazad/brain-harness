// Where the published packages are: a release of the repository on GitHub, app-v<version>. Used by the website's section
// "Get the app" (components/Downloads.jsx) and by app/release.mjs, which runs in Node. Not in the apps. NO IMPORTS.

const REPOSITORY = "https://github.com/maahyarazad/brain-harness";

export const releaseTag = (version) => `app-v${version}`;

/** @param {{ version: string, name: string }} file an entry of downloads.json */
export const downloadAddress = ({ version, name }) => `${REPOSITORY}/releases/download/${releaseTag(version)}/${name}`;
