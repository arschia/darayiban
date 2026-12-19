import crypto from "node:crypto";

export const DEFAULT_MOBILLET_BASE_URL = "https://mobillet.sb24.com/";
export const MOBILLET_APP_VERSION = "5.8.2";
export const MOBILLET_COOKIE_NAME = "darayiban_mobillet_session";

// Only these non-GET upstream routes are permitted. All money-moving and write routes are blocked.
const ALLOWED_UPSTREAM_POSTS = new Set([
  "user/login",
  "verification/generate-code",
  "user/verify-mobile",
]);

export type MobilletSession = {
  deviceUid: string;
  accessToken?: string;
  trustedDevice?: boolean | null;
  shouldChangePassword?: boolean;
  expiresAt?: number | null;
  encryption?: { secret: string; publicKey: string };
  cookies?: Record<string, string>;
};

export type NormalizedTransactionRow = {
  type: "deposit" | "withdrawal";
  amount: number;
  currency: "IRR";
  description: string | null;
  from_card: string | null;
  to_card: string | null;
  transaction_time: string;
  category: string;
  tags: string[];
  bank_name: string;
  source: "import";
  external_ref: string;
};

export class MobilletError extends Error {
  status: number;
  code?: number | string;

  constructor(message: string, status = 502, code?: number | string) {
    super(message);
    this.name = "MobilletError";
    this.status = status;
    this.code = code;
  }
}

export function normalizeDigits(value: string): string {
  return String(value)
    .replace(/[\u06f0-\u06f9]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[\u0660-\u0669]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

export function sealPassword(value: string, publicKeyBase64: string, secret: string): string {
  const key = crypto.createPublicKey({
    key: Buffer.from(publicKeyBase64, "base64"),
    format: "der",
    type: "spki",
  });
  return crypto
    .publicEncrypt(
      { key, padding: crypto.constants.RSA_PKCS1_PADDING },
      Buffer.from(String(value) + secret, "utf8"),
    )
    .toString("base64");
}

export function getMobilletBaseUrl(): string {
  const raw = process.env.MOBILLET_BASE_URL?.trim() || DEFAULT_MOBILLET_BASE_URL;
  return raw.endsWith("/") ? raw : `${raw}/`;
}

export function getSessionState(session: MobilletSession | null) {
  if (!session?.accessToken) {
    return { loggedIn: false, state: "logged_out" as const, trustedDevice: null, deviceVerificationRequired: false };
  }
  const expired = typeof session.expiresAt === "number" && session.expiresAt <= Date.now();
  if (expired) {
    return { loggedIn: false, state: "expired" as const, trustedDevice: session.trustedDevice ?? null, deviceVerificationRequired: false };
  }
  if (session.trustedDevice === false) {
    return { loggedIn: false, state: "otp_required" as const, trustedDevice: false, deviceVerificationRequired: true };
  }
  return {
    loggedIn: !session.shouldChangePassword,
    state: session.shouldChangePassword ? ("password_change_required" as const) : ("authenticated" as const),
    trustedDevice: session.trustedDevice ?? null,
    deviceVerificationRequired: false,
  };
}

function getCookieKey(): Buffer | null {
  const secret = process.env.MOBILLET_COOKIE_SECRET?.trim();
  if (!secret) return null;
  return crypto.createHash("sha256").update(secret).digest();
}

export function encodeSessionCookie(session: MobilletSession): string {
  const json = JSON.stringify(session);
  const key = getCookieKey();
  if (!key) return `plain.${Buffer.from(json, "utf8").toString("base64url")}`;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decodeSessionCookie(value: string | undefined): MobilletSession | null {
  if (!value) return null;
  try {
    if (value.startsWith("gcm.")) {
      const key = getCookieKey();
      if (!key) return null;
      const [, ivB64, tagB64, dataB64] = value.split(".");
      if (!ivB64 || !tagB64 || !dataB64) return null;
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
      decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataB64, "base64url")),
        decipher.final(),
      ]);
      return JSON.parse(decrypted.toString("utf8")) as MobilletSession;
    }
    if (value.startsWith("plain.")) {
      return JSON.parse(Buffer.from(value.slice(6), "base64url").toString("utf8")) as MobilletSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function createEmptySession(): MobilletSession {
  return { deviceUid: crypto.randomUUID(), cookies: {} };
}

export async function mobilletRequest<T = Record<string, unknown>>(
  session: MobilletSession,
  route: string,
  options: {
    method?: "GET" | "POST";
    body?: Record<string, unknown>;
    query?: Record<string, string | number | undefined>;
    headers?: Record<string, string>;
    auth?: boolean;
    fetchImpl?: typeof fetch;
    baseUrl?: string;
  } = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase() as "GET" | "POST";
  if (method !== "GET" && !(method === "POST" && ALLOWED_UPSTREAM_POSTS.has(route))) {
    throw new MobilletError(`read-only mode: ${method} ${route} is disabled`, 403);
  }

  const baseUrl = options.baseUrl ?? getMobilletBaseUrl();
  const baseOrigin = new URL(baseUrl).origin;
  const url = new URL(route, baseUrl);
  if (url.origin !== baseOrigin) {
    throw new MobilletError("invalid upstream route", 400);
  }

  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== null) url.searchParams.append(k, String(v));
  }

  const auth = options.auth ?? true;
  if (auth && !session.accessToken) {
    throw new MobilletError("login required", 401);
  }

  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-language": "fa-IR",
    origin: "https://app.sb24.com",
    referer: "https://app.sb24.com/",
    appVersion: "5080200000",
    platform: "PWA",
    deviceUid: session.deviceUid,
    ...options.headers,
  };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (auth && session.accessToken) headers.authorization = `Bearer ${session.accessToken}`;
  const cookies = session.cookies ?? {};
  if (Object.keys(cookies).length) {
    headers.cookie = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(25000),
      redirect: "error",
    });
  } catch {
    throw new MobilletError(
      "اتصال به سرور موبایلت برقرار نشد (احتمالاً به دلیل IP غیرایرانی یا تایم‌اوت). در صورت استفاده از Vercel، آدرس MOBILLET_BASE_URL ایرانی تنظیم کنید.",
      502,
    );
  }

  const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  if (setCookies.length) {
    session.cookies = { ...cookies };
    for (const rawCookie of setCookies) {
      const pair = rawCookie.split(";", 1)[0];
      const at = pair.indexOf("=");
      if (at > 0) {
        const name = pair.slice(0, at);
        const value = pair.slice(at + 1);
        if (!value || /(?:^|;)\s*max-age=0(?:;|$)/i.test(rawCookie)) {
          delete session.cookies[name];
        } else {
          session.cookies[name] = value;
        }
      }
    }
  }

  let data: Record<string, unknown>;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new MobilletError("پاسخ غیرمنتظره از سرور موبایلت دریافت شد.", 502);
  }

  const status = data?.status as { code?: number; message?: string } | undefined;
  const code = status?.code;
  if (typeof code !== "number") {
    throw new MobilletError("پاسخ بانک فاقد کد وضعیت است.", 502);
  }
  if (code === 1403) {
    session.trustedDevice = false;
    throw new MobilletError("نیاز به تایید پیامکی دستگاه (OTP) است.", 403, code);
  }
  if ([-401, -412].includes(code) || res.status === 401) {
    delete session.accessToken;
    throw new MobilletError("نشست موبایلت منقضی شده؛ دوباره وارد شوید.", 401, code);
  }
  if (!res.ok || code !== 0) {
    throw new MobilletError(status?.message || "درخواست توسط بانک رد شد.", res.ok ? 422 : 502, code);
  }
  return data as T;
}

export async function configureMobillet(session: MobilletSession, fetchImpl?: typeof fetch) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "secp384r1" });
  const data = await mobilletRequest<{ ecPublicKey?: string; publicKey?: string }>(session, "config", {
    auth: false,
    headers: {
      ecPublicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    },
    fetchImpl,
  });
  if (!data.ecPublicKey || !data.publicKey) {
    throw new MobilletError("کلیدهای رمزنگاری از سرور بانک دریافت نشد.", 502);
  }
  const peer = crypto.createPublicKey({
    key: Buffer.from(data.ecPublicKey, "base64"),
    format: "der",
    type: "spki",
  });
  const secret = crypto.diffieHellman({ privateKey, publicKey: peer }).toString("base64");
  session.encryption = { secret, publicKey: data.publicKey };
}

export function normalizeMobilletTransaction(
  raw: Record<string, unknown>,
  depositNumber?: string,
): NormalizedTransactionRow | null {
  const id = raw.id ?? raw.transactionId ?? raw.referenceNumber;
  if (id === undefined || id === null || String(id).trim() === "") return null;

  const rawAmount = Number(raw.amount ?? raw.transactionAmount ?? 0);
  if (!Number.isFinite(rawAmount) || rawAmount === 0) return null;

  const kindText = String(raw.type ?? raw.transactionType ?? raw.depositOrWithdrawal ?? "").toUpperCase();
  const isDeposit =
    kindText.includes("DEPOSIT") ||
    kindText.includes("CREDIT") ||
    raw.isDeposit === true ||
    rawAmount > 0 && !kindText.includes("WITHDRAW") && !kindText.includes("DEBIT");
  const type: "deposit" | "withdrawal" = isDeposit ? "deposit" : "withdrawal";

  const rawDate = raw.date ?? raw.transactionDate ?? raw.createdAt ?? raw.timestamp;
  let transactionTime: string;
  if (typeof rawDate === "number" && Number.isFinite(rawDate)) {
    transactionTime = new Date(rawDate < 1e12 ? rawDate * 1000 : rawDate).toISOString();
  } else if (typeof rawDate === "string" && !Number.isNaN(Date.parse(rawDate))) {
    transactionTime = new Date(rawDate).toISOString();
  } else {
    transactionTime = new Date().toISOString();
  }

  const desc = [raw.description, raw.note, raw.title, raw.trackerId ? `پیگیری: ${raw.trackerId}` : ""]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join(" — ");

  return {
    type,
    amount: Math.abs(Math.round(rawAmount)),
    currency: "IRR",
    description: desc || (type === "deposit" ? "واریز موبایلت سامان" : "برداشت موبایلت سامان"),
    from_card: type === "withdrawal" ? (depositNumber ?? null) : null,
    to_card: type === "deposit" ? (depositNumber ?? null) : null,
    transaction_time: transactionTime,
    category: "سایر",
    tags: ["موبایلت"],
    bank_name: "بانک سامان",
    source: "import",
    external_ref: `mobillet:${String(id).trim()}`,
  };
}
