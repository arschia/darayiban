import { existsSync } from "node:fs";
import readline from "node:readline";
import {
  MOBILLET_APP_VERSION,
  MobilletError,
  configureMobillet,
  createEmptySession,
  extractMobilletBalance,
  fetchMobilletTransactionsRange,
  getSessionState,
  jalaliMonthToEpochRange,
  mobilletRequest,
  normalizeDigits,
  redactSecrets,
  sealPassword,
} from "../../lib/mobillet.ts";
import {
  clearMobilletState,
  defaultMobilletStatePath,
  loadMobilletState,
  saveMobilletState,
} from "../../lib/mobillet-state.ts";

const MIN_DELAY_MS = 1100;
const SYNC_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_BATCH_SIZE = 100;
const DEFAULT_SUPABASE_FUNCTIONS_URL = "https://iilpkekzjbwqlvjtcbqs.supabase.co/functions/v1";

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
    if (stdin.isTTY && typeof stdin.setRawMode === "function") stdin.setRawMode(true);
    stdin.resume();
    let value = "";
    const cleanup = () => {
      stdin.off("data", onData);
      if (stdin.isTTY && typeof stdin.setRawMode === "function") stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };
    const onData = (chunk) => {
      for (const ch of chunk.toString("utf8")) {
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

async function resolvePassphrase() {
  if (process.env.MOBILLET_STATE_KEY?.trim()) return undefined;
  return promptHidden("Local state passphrase (hidden, min 8 chars): ");
}

async function withBackoff(fn) {
  const delays = [1500, 3500];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof MobilletError && (err.status === 401 || err.status === 403 || err.status === 422 || err.status === 400)) {
        throw err;
      }
      if (attempt >= delays.length) throw err;
      await sleep(delays[attempt]);
    }
  }
}

function parseFlagValue(args, flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : undefined;
}

function parseRange(args) {
  const monthArg = parseFlagValue(args, "--month");
  if (monthArg) {
    const m = normalizeDigits(monthArg).match(/^(\d{4})[/-](\d{1,2})$/);
    if (!m) throw new Error("--month must be YYYY/MM (e.g. 1405/09 for Azar)");
    return jalaliMonthToEpochRange(Number(m[1]), Number(m[2]));
  }
  const daysArg = parseFlagValue(args, "--days");
  const days = daysArg ? Number(daysArg) : 30;
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw new Error("--days must be an integer between 1 and 365");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  return { fromDate: nowSec - days * 86400, toDate: nowSec };
}

async function cmdLogin() {
  const passphrase = await resolvePassphrase();
  const username = normalizeDigits(await promptText("Saman Mobillet username: "));
  const password = normalizeDigits(await promptHidden("Saman Mobillet password (hidden): "));
  if (!username || !password) throw new Error("Username and password are required.");

  const existing = existsSync(defaultMobilletStatePath())
    ? await loadMobilletState({ passphrase }).catch(() => null)
    : null;
  const session = existing ? { ...existing } : createEmptySession();
  delete session.accessToken;
  delete session.trustedDevice;
  delete session.expiresAt;

  await configureMobillet(session);
  if (!session.encryption) throw new Error("Encryption handshake did not return keys.");

  await sleep(MIN_DELAY_MS);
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
  if (Number.isFinite(loginData.tokenExpiration)) session.expiresAt = loginData.tokenExpiration;
  if (loginData.shouldChangePassword) {
    throw new Error("Bank requires password change in the Mobillet app.");
  }

  if (loginData.trustedDevice === false) {
    await sleep(MIN_DELAY_MS);
    await mobilletRequest(session, "verification/generate-code", {
      method: "POST",
      body: { reason: "VERIFY_MOBILE_NUMBER" },
    });
    const otp = normalizeDigits(await promptText("Enter SMS OTP code: "));
    await sleep(MIN_DELAY_MS);
    await mobilletRequest(session, "user/verify-mobile", {
      method: "POST",
      body: { verificationCode: otp, reason: "VERIFY_MOBILE_NUMBER" },
    });
    session.trustedDevice = true;
  }

  const savedPath = await saveMobilletState(session, { passphrase });
  console.log(`Mobillet session saved encrypted at: ${savedPath}`);
}

async function cmdStatus() {
  if (!existsSync(defaultMobilletStatePath())) {
    console.log(JSON.stringify({ ok: true, state: "logged_out", stateFilePresent: false }, null, 2));
    return;
  }
  const passphrase = await resolvePassphrase();
  const state = await loadMobilletState({ passphrase });
  console.log(
    JSON.stringify(
      {
        ok: true,
        stateFilePresent: true,
        ...getSessionState(state),
        lastSyncAt: state?.lastSyncAt ?? null,
        lastSummary: state?.lastSummary ?? null,
        lastError: state?.lastError ?? null,
      },
      null,
      2,
    ),
  );
}

async function cmdSync(args) {
  if (process.env.MOBILLET_DISABLED === "1") {
    throw new Error("MOBILLET_DISABLED=1 kill switch is active.");
  }
  const dryRun = args.includes("--dry-run");
  const force = args.includes("--force");
  const passphrase = await resolvePassphrase();
  const state = await loadMobilletState({ passphrase });
  const sessionState = getSessionState(state);
  if (!state || !sessionState.loggedIn) {
    throw new Error("No active Mobillet session. Run: npm run bridge:mobillet -- login");
  }

  if (!dryRun && !force && state.lastSyncAt) {
    const elapsed = Date.now() - Date.parse(state.lastSyncAt);
    if (Number.isFinite(elapsed) && elapsed < SYNC_COOLDOWN_MS) {
      const mins = Math.ceil((SYNC_COOLDOWN_MS - elapsed) / 60000);
      throw new Error(`Last sync was under 30 minutes ago. Wait ${mins}m or pass --force.`);
    }
  }

  const bridgeToken = process.env.MOBILLET_BRIDGE_TOKEN?.trim();
  const functionsBase = (process.env.SUPABASE_FUNCTIONS_URL?.trim() || DEFAULT_SUPABASE_FUNCTIONS_URL).replace(/\/$/, "");
  if (!dryRun && !bridgeToken) {
    throw new Error("MOBILLET_BRIDGE_TOKEN env var is required to upload synced data.");
  }

  const { fromDate, toDate } = parseRange(args);
  const depositsResp = await withBackoff(() => mobilletRequest(state, "account/deposits"));
  const deposits = Array.isArray(depositsResp.deposits) ? depositsResp.deposits : [];

  const balances = [];
  const allTransactions = [];
  for (const deposit of deposits) {
    if (!deposit?.number) continue;
    const bal = extractMobilletBalance(deposit);
    if (bal) balances.push(bal);

    await sleep(MIN_DELAY_MS);
    const result = await withBackoff(() =>
      fetchMobilletTransactionsRange(state, {
        depositNumber: deposit.number,
        accountHint: bal?.account_hint,
        fromDate,
        toDate,
        pageSize: 50,
        maxPages: 15,
        delayMs: MIN_DELAY_MS,
      }),
    );
    allTransactions.push(...result.transactions);
  }

  if (dryRun && !bridgeToken) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          depositsCount: deposits.length,
          balancesCount: balances.length,
          transactionsFetched: allTransactions.length,
          sampleBalances: balances.map((b) => ({
            bank: b.bank_name,
            hintLast4: b.account_hint.slice(-4),
            balanceToman: Math.round(b.balance_irr / 10),
          })),
        },
        null,
        2,
      ),
    );
    await saveMobilletState(state, { passphrase });
    return;
  }

  const summary = { inserted: 0, linked: 0, skipped: 0, ambiguous: 0, balancesUpdated: 0 };
  const chunks = [];
  for (let i = 0; i < Math.max(1, allTransactions.length); i += MAX_BATCH_SIZE) {
    chunks.push(allTransactions.slice(i, i + MAX_BATCH_SIZE));
  }

  for (let i = 0; i < chunks.length; i++) {
    const res = await fetch(`${functionsBase}/ingest-bank-sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-selfmali-token": bridgeToken,
      },
      body: JSON.stringify({
        dryRun,
        transactions: chunks[i],
        balances: i === 0 ? balances : [],
      }),
    });
    const payload = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok || !payload.ok) {
      throw new Error(`Sync endpoint failed (${res.status}): ${payload.error || "unknown"}`);
    }
    summary.inserted += payload.inserted ?? 0;
    summary.linked += payload.linked ?? 0;
    summary.skipped += payload.skipped ?? 0;
    summary.ambiguous += payload.ambiguous ?? 0;
    summary.balancesUpdated += payload.balancesUpdated ?? 0;
  }

  if (!dryRun) {
    state.lastSyncAt = new Date().toISOString();
    state.lastSummary = summary;
    delete state.lastError;
    await saveMobilletState(state, { passphrase });
  }
  console.log(JSON.stringify({ ok: true, dryRun, ...summary }, null, 2));
}

async function cmdLogout() {
  const removed = await clearMobilletState();
  console.log(removed ? "Encrypted Mobillet state wiped." : "No Mobillet state found.");
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "login") return cmdLogin();
  if (cmd === "status") return cmdStatus();
  if (cmd === "sync") return cmdSync(rest);
  if (cmd === "logout") return cmdLogout();
  console.log("Usage: node tools/mobillet-bridge/cli.mjs <login|status|sync [--days 30|--month 1405/09] [--dry-run] [--force]|logout>");
  process.exit(1);
}

main().catch((err) => {
  console.error("Bridge error:", redactSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
