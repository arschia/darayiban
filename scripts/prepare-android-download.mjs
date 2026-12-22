import { createHash } from "node:crypto";
import { mkdir, readdir, rename, writeFile, rm } from "node:fs/promises";
import { apk, download, releaseUrl } from "../lib/android-release.ts";

const directory = new URL("../public/downloads/", import.meta.url);
await mkdir(directory, { recursive: true });
for (const name of await readdir(directory)) {
  if (/^darayiban-android.*\.apk(?:\.sha256|\.tmp)?$/.test(name)) {
    await rm(new URL(name, directory));
  }
}
if (download === null) {
  console.log("Android release pending. Both web download links are disabled.");
} else {
  const response = await fetch(releaseUrl, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw Error("Android release download failed: HTTP " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length !== download.size ||
      createHash("sha256").update(bytes).digest("hex") !== download.sha256) {
    throw Error("Android release size or SHA-256 mismatch");
  }
  const temporary = new URL(apk + ".tmp", directory);
  await writeFile(temporary, bytes);
  await rename(temporary, new URL(apk, directory));
  await writeFile(new URL(apk + ".sha256", directory), download.sha256 + "  " + apk + "\n");
  console.log("Verified " + apk);
}
