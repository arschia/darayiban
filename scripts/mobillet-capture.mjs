import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import {
  MOBILLET_APP_VERSION,
  configureMobillet,
  createEmptySession,
  mobilletRequest,
  normalizeDigits,
  redactSecrets,
  sealPassword,
} from "../lib/mobillet.ts";
import {
  buildMobilletSchemaMarkdown,
  sanitizeMobilletPayload,
  scanSanitizedPayload,
} from "../lib/mobillet-sanitizer.ts";

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, ".mobillet-capture", "raw");
const DEFAULT_DENY_FILE = path.join(ROOT, ".mobillet-capture", "deny.txt");
const FIXTURES_DIR = path.join(ROOT, "tests", "fixtures", "mobillet");
const SCHEMA_DOC_PATH = path.join(ROOT, "docs", "MOBILLET_API_SCHEMA.md");
const MIN_REQUEST_DELAY_MS = 1100;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function promptText(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    if (stdin.isTTY && typeof stdin.setRawMode === "function") {
      stdin.setRawMode(true);
    }
    stdin.resume();
    let value = "";
    const cleanup = () => {
      stdin.off("data", onData);
      if (stdin.isTTY && typeof stdin.setRawMode === "function") {
        stdin.setRawMode(Boolean(wasRaw));
      }
      stdin.pause();
    };
    const onData = (chunk) => {
      const str = chunk.toString("utf8");
      for (const ch of str) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Aborted by user"));
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value.length > 0) value = value.slice(0, -1);
          continue;
        }
        value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function readDenyList(denyFilePath) {
  if (!existsSync(denyFilePath)) return [];
  const raw = await readFile(denyFilePath, "utf8");
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 2 && !line.startsWith("#"));
}

async function writeSanitizedAndSchema(depositsRaw, page0Raw, page1Raw, denyList) {
  await mkdir(FIXTURES_DIR, { recursive: true });
  const depositsSanitized = sanitizeMobilletPayload(depositsRaw, { denyList });
  const page0Sanitized = sanitizeMobilletPayload(page0Raw, { denyList });
  const page1Sanitized = sanitizeMobilletPayload(page1Raw, { denyList });

  for (const [name, obj] of [
    ["deposits.json", depositsSanitized],
    ["transactions-page-0.json", page0Sanitized],
    ["transactions-page-1.json", page1Sanitized],
  ]) {
    const findings = scanSanitizedPayload(obj, denyList);
    if (findings.length > 0) {
      throw new Error(`Sanitizer check failed on ${name}: ${findings.join("; ")}`);
    }
    await writeFile(
      path.join(FIXTURES_DIR, name),
      `${JSON.stringify(obj, null, 2)}\n`,
      "utf8",
    );
  }

  const schemaMd = buildMobilletSchemaMarkdown({
    deposits: depositsSanitized,
    transactionsPages: [page0Sanitized, page1Sanitized],
  });
  await mkdir(path.dirname(SCHEMA_DOC_PATH), { recursive: true });
  await writeFile(SCHEMA_DOC_PATH, `${schemaMd}\n`, "utf8");
}

async function main() {
  const args = process.argv.slice(2);
  const denyIndex = args.indexOf("--deny-file");
  const denyFilePath =
    denyIndex >= 0 && args[denyIndex + 1] ? path.resolve(args[denyIndex + 1]) : DEFAULT_DENY_FILE;
  const denyList = await readDenyList(denyFilePath);

  if (args.includes("--reprocess")) {
    const depositsRaw = JSON.parse(await readFile(path.join(RAW_DIR, "deposits.json"), "utf8"));
    const page0Raw = JSON.parse(await readFile(path.join(RAW_DIR, "transactions-page-0.json"), "utf8"));
    const page1Raw = JSON.parse(await readFile(path.join(RAW_DIR, "transactions-page-1.json"), "utf8"));
    await writeSanitizedAndSchema(depositsRaw, page0Raw, page1Raw, denyList);
    console.log("Regenerated sanitized fixtures and docs/MOBILLET_API_SCHEMA.md from local raw capture.");
    return;
  }

  const username = normalizeDigits(await promptText("Saman Mobillet username: "));
  const password = normalizeDigits(await promptHidden("Saman Mobillet password (hidden): "));
  if (!username || !password) {
    throw new Error("Username and password are required.");
  }

  const session = createEmptySession();
  await configureMobillet(session);
  if (!session.encryption) throw new Error("Missing encryption handshake keys.");

  await sleep(MIN_REQUEST_DELAY_MS);
  const loginData = await mobilletRequest(session, "user/login", {
    method: "POST",
    auth: false,
    body: {
      username,
      password: sealPassword(password, session.encryption.publicKey, session.encryption.secret),
      loginType: "STATIC",
      appVersion: MOBILLET_APP_VERSION,
      deviceInfo: {
        brandModel: "",
        os: "Windows",
        osVersion: "10",
        brand: "",
        deviceUid: session.deviceUid,
        appVersion: MOBILLET_APP_VERSION,
        platform: "PWA",
      },
    },
  });

  if (!loginData.accessToken) throw new Error("Bank login returned no access token.");
  session.accessToken = loginData.accessToken;
  session.trustedDevice = loginData.trustedDevice;
  if (loginData.shouldChangePassword) {
    throw new Error("Bank reports password change required; please update it in the bank app first.");
  }

  if (loginData.trustedDevice === false) {
    await sleep(MIN_REQUEST_DELAY_MS);
    await mobilletRequest(session, "verification/generate-code", {
      method: "POST",
      body: { reason: "VERIFY_MOBILE_NUMBER" },
    });
    const otp = normalizeDigits(await promptText("Enter SMS OTP verification code: "));
    await sleep(MIN_REQUEST_DELAY_MS);
    await mobilletRequest(session, "user/verify-mobile", {
      method: "POST",
      body: { verificationCode: otp, reason: "VERIFY_MOBILE_NUMBER" },
    });
    session.trustedDevice = true;
  }

  await sleep(MIN_REQUEST_DELAY_MS);
  const depositsRaw = await mobilletRequest(session, "account/deposits");
  const deposits = Array.isArray(depositsRaw.deposits) ? depositsRaw.deposits.filter((d) => d?.number) : [];
  if (deposits.length === 0) throw new Error("No deposits returned by account/deposits.");

  let chosen = deposits[0].number;
  if (deposits.length > 1) {
    console.log("Available deposits:");
    deposits.forEach((d, idx) => {
      const tail = String(d.number).slice(-4);
      console.log(`  [${idx}] ****${tail}`);
    });
    const picked = Number(await promptText(`Select deposit index (0-${deposits.length - 1}): `));
    if (!Number.isInteger(picked) || picked < 0 || picked >= deposits.length) {
      throw new Error("Invalid deposit selection.");
    }
    chosen = deposits[picked].number;
  }

  await sleep(MIN_REQUEST_DELAY_MS);
  const page0Raw = await mobilletRequest(session, "transactions", {
    query: { depositNumber: chosen, page: 0, size: 20 },
  });

  await sleep(MIN_REQUEST_DELAY_MS);
  const page1Raw = await mobilletRequest(session, "transactions", {
    query: { depositNumber: chosen, page: 1, size: 20 },
  });

  await mkdir(RAW_DIR, { recursive: true, mode: 0o700 });
  for (const [name, obj] of [
    ["deposits.json", depositsRaw],
    ["transactions-page-0.json", page0Raw],
    ["transactions-page-1.json", page1Raw],
  ]) {
    await writeFile(path.join(RAW_DIR, name), `${JSON.stringify(obj, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  await writeSanitizedAndSchema(depositsRaw, page0Raw, page1Raw, denyList);
  console.log("Capture complete:");
  console.log("  RAW (gitignored): .mobillet-capture/raw/");
  console.log("  Sanitized fixtures: tests/fixtures/mobillet/");
  console.log("  Schema report: docs/MOBILLET_API_SCHEMA.md");
}

main().catch((err) => {
  console.error("Capture failed:", redactSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
