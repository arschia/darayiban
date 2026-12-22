import version from "../android-version.json" with { type: "json" };
import pin from "../android-download.json" with { type: "json" };

export const { versionName, versionCode } = version;
export const tag = "android-v" + versionName;
export const apk = "darayiban-android-" + versionName + ".apk";
export const releaseUrl = "https://github.com/arschia/darayiban/releases/download/" + tag + "/" + apk;
export const notes = "docs/ANDROID_" + versionName + ".md";
export type Pin = { asset: string; size: number; sha256: string };
export function validatePin(value: Pin | null) {
  if (value === null) return null;
  if (value.asset !== apk || !Number.isSafeInteger(value.size) || value.size <= 0 ||
      !/^[0-9a-f]{64}$/.test(value.sha256)) throw Error("Invalid or stale Android release pin");
  return value;
}
export const download = validatePin(pin);
