import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const separator = args.indexOf("--");
const envArgs = separator === -1 ? [] : args.slice(0, separator);
const cmdArgs = separator === -1 ? args : args.slice(separator + 1);
const env = { ...process.env };

for (const pair of envArgs) {
  const eq = pair.indexOf("=");
  if (eq > 0) env[pair.slice(0, eq)] = pair.slice(eq + 1);
}

const [cmd, ...rest] = cmdArgs;
if (!cmd) {
  console.error("Usage: node scripts/run-with-env.mjs KEY=VAL -- command [args...]");
  process.exit(1);
}

const result = spawnSync(cmd, rest, {
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
});
process.exit(result.status ?? 1);
