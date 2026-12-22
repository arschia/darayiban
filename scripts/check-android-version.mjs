import { execFileSync } from "node:child_process";
import { accessSync, appendFileSync } from "node:fs";
import { versionName, versionCode, tag, apk, notes, download } from "../lib/android-release.ts";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const base = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(base)) throw Error("Expected base commit");
const current = { versionName, versionCode };
const components = (v) => {
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(v.versionName) ||
      !Number.isSafeInteger(v.versionCode) || v.versionCode < 1 || v.versionCode > 2100000000)
    throw Error("Invalid Android version");
  return v.versionName.split(".").map(Number);
};
let previous;
if (git("ls-tree", base, "android-version.json")) {
  previous = JSON.parse(git("show", base + ":android-version.json"));
} else {
  const gradle = git("show", base + ":android/app/build.gradle");
  previous = { versionName: gradle.match(/versionName "([^"]+)"/)[1],
    versionCode: Number(gradle.match(/versionCode (\d+)/)[1]) };
}
const old = components(previous);
const parts = components(current);
const first = parts.findIndex((n, i) => n !== old[i]);
if (first < 0 || parts[first] <= old[first] || versionCode <= previous.versionCode)
  throw Error("Android changes require a higher versionName and versionCode");
if (download !== null) throw Error("Reset android-download.json to null before release");
accessSync(notes);
const outputs = { tag, apk, notes, versionName, versionCode };
console.log(outputs);
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(outputs).map(([k,v]) => k + "=" + v + "\n").join(""));
