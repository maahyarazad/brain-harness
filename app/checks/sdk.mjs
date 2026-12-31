// Where the Android SDK is.
import { existsSync } from "node:fs";
import path from "node:path";

/** ANDROID_HOME, or where Android Studio puts it. Null when there is none. */
export function findSdk() {
  const { ANDROID_HOME, LOCALAPPDATA, HOME } = process.env;
  const places = [ANDROID_HOME, LOCALAPPDATA && path.join(LOCALAPPDATA, "Android/Sdk"), HOME && path.join(HOME, "Android/Sdk"), HOME && path.join(HOME, "Library/Android/sdk")];
  return places.find((folder) => folder && existsSync(folder)) ?? null;
}
