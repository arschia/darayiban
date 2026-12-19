import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, ".capacitor-server-backup");
const serverOnlyDirs = ["api", "mobillet-test"];
const moved = [];

if (existsSync(backupDir)) {
  throw new Error(`Unexpected backup directory exists at ${backupDir}; restore or remove it first.`);
}

try {
  mkdirSync(backupDir, { recursive: true });
  for (const name of serverOnlyDirs) {
    const src = path.join(root, "app", name);
    const dest = path.join(backupDir, name);
    if (existsSync(src)) {
      renameSync(src, dest);
      moved.push({ src, dest });
    }
  }

  rmSync(path.join(root, ".next"), { recursive: true, force: true });

  const result = spawnSync("npx", ["next", "build", "--webpack"], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      CAPACITOR_BUILD: "1",
    },
    shell: process.platform === "win32",
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
} finally {
  for (const { src, dest } of moved.reverse()) {
    if (existsSync(dest) && !existsSync(src)) {
      renameSync(dest, src);
    }
  }
  rmSync(backupDir, { recursive: true, force: true });
}
