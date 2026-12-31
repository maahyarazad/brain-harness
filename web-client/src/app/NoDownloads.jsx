// In place of studio/components/Downloads.jsx: the website offers the apps for download, and an app has nothing to offer.
// No text of that section may stand here, because this file is in the apps (build/checkAppBuild.js looks for them).

export const HAS_DOWNLOADS = false;
export const DOWNLOADS_LINK = null;

export default function NoDownloads() {
  return null;
}
