import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { MobilletSession } from "./mobillet.ts";

export type PersistedSyncStats = {
  lastSyncAt?: string;
  lastSummary?: {
    inserted: number;
    linked: number;
    skipped: number;
    ambiguous: number;
    balancesUpdated: number;
  };
  lastError?: string;
};

export type PersistedMobilletState = MobilletSession & PersistedSyncStats;

type EncryptedEnvelope = {
  v: 1;
  kdf: "env-sha256" | "scrypt";
  salt?: string;
  iv: string;
  tag: string;
  data: string;
};

export function defaultMobilletStatePath(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "darayiban", "mobillet-state.enc");
  }
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(xdgConfig, "darayiban", "mobillet-state.enc");
}

function deriveKey(passphrase?: string, existingSalt?: Buffer): {
  key: Buffer;
  kdf: "env-sha256" | "scrypt";
  salt?: Buffer;
} {
  const envKey = process.env.MOBILLET_STATE_KEY?.trim();
  if (envKey) {
    if (envKey.length < 16) {
      throw new Error("MOBILLET_STATE_KEY must be at least 16 characters.");
    }
    return {
      key: crypto.createHash("sha256").update(envKey).digest(),
      kdf: "env-sha256",
    };
  }
  if (!passphrase || passphrase.length < 8) {
    throw new Error("Passphrase (min 8 chars) or MOBILLET_STATE_KEY is required to unlock Mobillet state.");
  }
  const salt = existingSalt ?? crypto.randomBytes(16);
  const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
  return { key, kdf: "scrypt", salt };
}

export async function saveMobilletState(
  state: PersistedMobilletState,
  options: { statePath?: string; passphrase?: string } = {},
): Promise<string> {
  const target = options.statePath ?? defaultMobilletStatePath();
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });

  const { key, kdf, salt } = deriveKey(options.passphrase);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(state), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedEnvelope = {
    v: 1,
    kdf,
    ...(salt ? { salt: salt.toString("base64") } : {}),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  };

  await writeFile(target, `${JSON.stringify(envelope)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  return target;
}

export async function loadMobilletState(
  options: { statePath?: string; passphrase?: string } = {},
): Promise<PersistedMobilletState | null> {
  const target = options.statePath ?? defaultMobilletStatePath();
  if (!existsSync(target)) return null;

  const raw = await readFile(target, "utf8");
  const envelope = JSON.parse(raw) as EncryptedEnvelope;
  if (envelope.v !== 1 || !envelope.iv || !envelope.tag || !envelope.data) {
    throw new Error("Encrypted state file format is invalid.");
  }

  let key: Buffer;
  if (envelope.kdf === "env-sha256") {
    const envKey = process.env.MOBILLET_STATE_KEY?.trim();
    if (!envKey) {
      throw new Error("MOBILLET_STATE_KEY is required to decrypt existing Mobillet state.");
    }
    key = crypto.createHash("sha256").update(envKey).digest();
  } else {
    if (!envelope.salt) throw new Error("Missing KDF salt in state file.");
    if (!options.passphrase) {
      throw new Error("Passphrase is required to decrypt Mobillet state.");
    }
    key = crypto.scryptSync(
      options.passphrase,
      Buffer.from(envelope.salt, "base64"),
      32,
      { N: 16384, r: 8, p: 1 },
    );
  }

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(envelope.data, "base64")),
    decipher.final(),
  ]).toString("utf8");

  return JSON.parse(plain) as PersistedMobilletState;
}

export async function clearMobilletState(
  options: { statePath?: string } = {},
): Promise<boolean> {
  const target = options.statePath ?? defaultMobilletStatePath();
  if (!existsSync(target)) return false;
  try {
    const info = await stat(target);
    if (info.size > 0) {
      await writeFile(target, Buffer.alloc(info.size, 0), { mode: 0o600 });
    }
  } finally {
    await rm(target, { force: true });
  }
  return true;
}
