import crypto from "node:crypto";

export const DEFAULT_MOBILLET_BASE_URL = "https://mobillet.sb24.com/";
export const MOBILLET_APP_VERSION = "5.8.2";
export const MOBILLET_COOKIE_NAME = "darayiban_mobillet_session";
export const MIN_COOKIE_SECRET_LENGTH = 32;

// Strict upstream allow-lists: only verified safe auth/read paths are permitted.
export const ALLOWED_UPSTREAM_GETS = new Set([
  "config",
  "account/deposits",
  "transactions",
]);

export const ALLOWED_UPSTREAM_POSTS = new Set([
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

export type MobilletDeposit = {
  id?: number;
  number: string;
  title?: string;
  label?: string;
  balance?: number | null;
  currency?: string;
  iban?: string;
  depositStatus?: string;
  card?: {
    pan?: string;
    securePan?: string;
    balance?: number | null;
    cardStatus?: string;
  };
};

export type MobilletBalanceRecord = {
  bank_name: "سامان";
  deposit_number: string;
  account_hint: string;
  title: string;
  balance_irr: number;
  currency: "IRR";
  reported_at: string;
};

export type MobilletTransactionElement = {
  id?: string | number;
  title?: string;
  amount?: number;
  currency?: string;
  persianDate?: string;
  longDate?: number;
  isWithdrawal?: boolean;
  description?: string;
  branch?: string | null;
  detail?: {
    withdrawal?: boolean;
    referralNumber?: string;
    paymentNumber?: string;
  };
};

export type MobilletTransactionPage = {
  elements?: MobilletTransactionElement[];
  hasNext?: boolean;
  hasPrevious?: boolean;
  numberOfElements?: number;
  page?: number;
  limit?: number;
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
    super(redactSecrets(message));
    this.name = "MobilletError";
    this.status = status;
    this.code = code;
  }
}

export function redactSecrets(input: string): string {
  return String(input)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/(x-api-key|x-selfmali-token|x-bridge-key|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/("(?:password|pin2|cvv2|accessToken|secret|ecPublicKey|publicKey)"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"')
    .replace(/\bIR\d{24}\b/gi, "IR[REDACTED]")
    .replace(/\b\d{16}\b/g, "[CARD_REDACTED]");
}

export function isMobilletWebEnabled(): boolean {
  const flag = process.env.MOBILLET_WEB_ENABLED?.trim();
  if (flag === "1") return true;
  if (flag === "0") return false;
  return process.env.NODE_ENV !== "production";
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

export function requireCookieSecretKey(): Buffer {
  const secret = process.env.MOBILLET_COOKIE_SECRET?.trim() ?? "";
  if (secret.length < MIN_COOKIE_SECRET_LENGTH) {
    throw new MobilletError(
      "پیکربندی امنیتی سرور کامل نیست (MOBILLET_COOKIE_SECRET باید حداقل ۳۲ کاراکتر باشد).",
      503,
      "COOKIE_SECRET_MISSING",
    );
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function encodeSessionCookie(session: MobilletSession): string {
  const key = requireCookieSecretKey();
  const json = JSON.stringify(session);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decodeSessionCookie(value: string | undefined): MobilletSession | null {
  const key = requireCookieSecretKey();
  if (!value || !value.startsWith("gcm.")) return null;
  try {
    const [, ivB64, tagB64, dataB64] = value.split(".");
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8")) as MobilletSession;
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
  const normalizedRoute = route.replace(/^\/+/, "");
  if (
    !/^[a-z0-9/_-]+$/i.test(normalizedRoute) ||
    normalizedRoute.includes("..") ||
    normalizedRoute.includes("//")
  ) {
    throw new MobilletError("مسیر درخواستی مجاز نیست.", 400);
  }
  const allowed =
    (method === "GET" && ALLOWED_UPSTREAM_GETS.has(normalizedRoute)) ||
    (method === "POST" && ALLOWED_UPSTREAM_POSTS.has(normalizedRoute));
  if (!allowed) {
    throw new MobilletError(`read-only mode: ${method} ${normalizedRoute} is disabled`, 403);
  }

  const baseUrl = options.baseUrl ?? getMobilletBaseUrl();
  const parsedBase = new URL(baseUrl);
  const baseOrigin = parsedBase.origin;
  const isLocalHost = parsedBase.hostname === "localhost" || parsedBase.hostname === "127.0.0.1";
  if (parsedBase.protocol !== "https:" && !isLocalHost) {
    throw new MobilletError("آدرس گیت‌وی موبایلت باید با HTTPS امن تنظیم شود.", 503, "INSECURE_GATEWAY");
  }
  const url = new URL(normalizedRoute, baseUrl);
  if (url.origin !== baseOrigin) {
    throw new MobilletError("invalid upstream route", 400);
  }

  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== null) url.searchParams.append(k, String(v));
  }

  const auth = options.auth ?? true;
  if (auth && !session.accessToken) {
    throw new MobilletError("ابتدا به موبایلت وارد شوید.", 401);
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
  const bridgeSecret = process.env.MOBILLET_BRIDGE_SECRET?.trim();
  const defaultOrigin = new URL(DEFAULT_MOBILLET_BASE_URL).origin;
  if (bridgeSecret && baseOrigin !== defaultOrigin) {
    headers["x-bridge-key"] = bridgeSecret;
  }
  if (baseOrigin !== defaultOrigin) {
    // Open a fresh socket per cross-region gateway request so idle/half-closed NAT sockets never stall.
    headers.connection = "close";
  }
  const cookies = session.cookies ?? {};
  if (Object.keys(cookies).length) {
    headers.cookie = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let res: Response;
  const startedAt = Date.now();
  try {
    res = await fetchImpl(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(28000),
      redirect: "error",
    });
  } catch (err) {
    const errObj = err as { name?: string; cause?: { code?: string; message?: string } };
    console.error("mobillet_fetch_error", {
      route: normalizedRoute,
      method,
      ms: Date.now() - startedAt,
      name: errObj?.name ?? "Error",
      code: errObj?.cause?.code ?? null,
    });
    throw new MobilletError(
      "اتصال به سرور موبایلت برقرار نشد.",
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

  const status = data?.status as { code?: number } | undefined;
  const code = status?.code;
  if (typeof code !== "number") {
    throw new MobilletError("پاسخ بانک فاقد کد وضعیت عددی است.", 502);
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
    // Never echo upstream messages or bodies back in error text.
    throw new MobilletError(`درخواست توسط سرور بانک رد شد (کد ${code}).`, res.ok ? 422 : 502, code);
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

function jalaliToGregorian(jy: number, jm: number, jd: number) {
  const y = jy + 1595;
  let days =
    -355668 +
    365 * y +
    Math.floor(y / 33) * 8 +
    Math.floor(((y % 33) + 3) / 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    days--;
    gy += 100 * Math.floor(days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthDays = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  let day = gd;
  while (gm <= 12 && day > monthDays[gm]) {
    day -= monthDays[gm];
    gm++;
  }
  return { gy, gm, gd: day };
}

export function jalaliMonthToEpochRange(jalaliYear: number, jalaliMonth: number): {
  fromDate: number;
  toDate: number;
} {
  if (!Number.isInteger(jalaliYear) || jalaliYear < 1380 || jalaliYear > 1500) {
    throw new MobilletError("سال شمسی نامعتبر است.", 400);
  }
  if (!Number.isInteger(jalaliMonth) || jalaliMonth < 1 || jalaliMonth > 12) {
    throw new MobilletError("ماه شمسی نامعتبر است.", 400);
  }
  const start = jalaliToGregorian(jalaliYear, jalaliMonth, 1);
  const nextYear = jalaliMonth === 12 ? jalaliYear + 1 : jalaliYear;
  const nextMonth = jalaliMonth === 12 ? 1 : jalaliMonth + 1;
  const nextStart = jalaliToGregorian(nextYear, nextMonth, 1);

  const startIso = `${start.gy}-${String(start.gm).padStart(2, "0")}-${String(start.gd).padStart(2, "0")}T00:00:00+03:30`;
  const endIso = `${nextStart.gy}-${String(nextStart.gm).padStart(2, "0")}-${String(nextStart.gd).padStart(2, "0")}T00:00:00+03:30`;
  return {
    fromDate: Math.floor(Date.parse(startIso) / 1000),
    toDate: Math.floor(Date.parse(endIso) / 1000) - 1,
  };
}

function parsePersianDateToIso(persianDate: unknown): string | null {
  if (typeof persianDate !== "string") return null;
  const normalized = normalizeDigits(persianDate.trim());
  const match = normalized.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return null;
  const { gy, gm, gd } = jalaliToGregorian(Number(match[1]), Number(match[2]), Number(match[3]));
  const hh = String(Number(match[4] ?? 12)).padStart(2, "0");
  const mm = String(Number(match[5] ?? 0)).padStart(2, "0");
  const ss = String(Number(match[6] ?? 0)).padStart(2, "0");
  const iso = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}T${hh}:${mm}:${ss}+03:30`;
  const ts = Date.parse(iso);
  return Number.isNaN(ts) ? null : new Date(ts).toISOString();
}

export function extractMobilletBalance(
  deposit: MobilletDeposit,
  reportedAt = new Date().toISOString(),
): MobilletBalanceRecord | null {
  if (!deposit?.number) return null;
  const rawBalance = deposit.balance;
  if (typeof rawBalance !== "number" || !Number.isFinite(rawBalance)) return null;
  const pan = deposit.card?.pan ?? deposit.card?.securePan ?? "";
  const panDigits = pan.replace(/\D/g, "");
  const accountHint = panDigits.length >= 4 ? panDigits.slice(-4) : deposit.number;
  return {
    bank_name: "سامان",
    deposit_number: deposit.number,
    account_hint: accountHint,
    title: (deposit.title || deposit.label || deposit.number).trim(),
    balance_irr: Math.round(rawBalance),
    currency: "IRR",
    reported_at: reportedAt,
  };
}

export function normalizeMobilletTransaction(
  raw: MobilletTransactionElement,
  depositNumber?: string,
  accountHint?: string,
): NormalizedTransactionRow | null {
  if (!raw || typeof raw !== "object") return null;

  const isWithdrawal =
    typeof raw.isWithdrawal === "boolean"
      ? raw.isWithdrawal
      : typeof raw.detail?.withdrawal === "boolean"
        ? raw.detail.withdrawal
        : null;
  if (isWithdrawal === null) return null;

  const rawAmount = Number(raw.amount ?? 0);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return null;

  let transactionTime: string | null = null;
  if (typeof raw.longDate === "number" && Number.isFinite(raw.longDate)) {
    const ms = raw.longDate < 1e12 ? raw.longDate * 1000 : raw.longDate;
    transactionTime = new Date(ms).toISOString();
  } else {
    transactionTime = parsePersianDateToIso(raw.persianDate);
  }
  if (!transactionTime) return null;

  const type: "deposit" | "withdrawal" = isWithdrawal ? "withdrawal" : "deposit";
  const rawId = raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : "";
  const externalRef = rawId
    ? `mobillet:${rawId}`
    : `mobillet:h_${crypto
        .createHash("sha256")
        .update(
          [
            depositNumber ?? "",
            transactionTime,
            Math.round(rawAmount),
            type,
            String(raw.title ?? ""),
            String(raw.description ?? ""),
          ].join("|"),
        )
        .digest("hex")
        .slice(0, 16)}`;

  const cleanPart = (value: unknown) =>
    typeof value === "string"
      ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim()
      : "";

  const descParts: string[] = [];
  const pushUnique = (part: string) => {
    if (!part) return;
    if (descParts.some((existing) => existing.includes(part))) return;
    descParts.push(part);
  };
  pushUnique(cleanPart(raw.description));
  pushUnique(cleanPart(raw.title));
  const branchText = cleanPart(raw.branch);
  if (branchText) pushUnique(`شعبه ${branchText}`);
  const referral = cleanPart(raw.detail?.referralNumber);
  if (referral) pushUnique(`پیگیری ${referral}`);
  const paymentNum = cleanPart(raw.detail?.paymentNumber);
  if (paymentNum) pushUnique(`شماره پرداخت ${paymentNum}`);

  const desc = descParts.join(" — ").slice(0, 280);
  const category = inferMobilletCategory(`${cleanPart(raw.title)} ${cleanPart(raw.description)}`);

  const cardOrDeposit = accountHint ?? depositNumber ?? null;

  return {
    type,
    amount: Math.round(rawAmount),
    currency: "IRR",
    description: desc || (type === "deposit" ? "واریز موبایلت سامان" : "برداشت موبایلت سامان"),
    from_card: type === "withdrawal" ? cardOrDeposit : null,
    to_card: type === "deposit" ? cardOrDeposit : null,
    transaction_time: transactionTime,
    category,
    tags: ["موبایلت"],
    bank_name: "سامان",
    source: "import",
    external_ref: externalRef,
  };
}

export function inferMobilletCategory(text: string): string {
  const value = normalizeDigits(text).replace(/ي/g, "ی").replace(/ك/g, "ک");
  if (/حقوق|دستمزد/.test(value)) return "حقوق";
  if (/قبض|قبوض|صورتحساب|مخابرات|شارژ|همراه اول|ایرانسل|رایتل|برق|گاز|آب/.test(value)) return "قبوض";
  if (/سوپر\s*مارکت|رستوران|کافه|فست\s*فود|غذا|نانوایی|شیرینی|پروتئین|خواربار|اسنپ\s*فود/.test(value)) return "خوراک";
  if (/اسنپ|تپسی|تاکسی|بنزین|سوخت|مترو|اتوبوس|هواپیما|قطار|بلیط|پارکینگ|عوارض/.test(value)) return "رفت‌وآمد";
  if (/انتقال|کارت به کارت|دریافت از کارت|پایا|ساتنا|شبا/.test(value)) return "انتقال وجه";
  if (/سینما|تئاتر|کنسرت|باشگاه|ورزش|تفریح|هتل|سفر/.test(value)) return "تفریح";
  if (/خرید|فروشگاه|پایانه فروش|دیجی|داروخانه|پوشاک/.test(value)) return "خرید";
  return "سایر";
}

export async function fetchMobilletTransactionsRange(
  session: MobilletSession,
  options: {
    depositNumber: string;
    accountHint?: string;
    fromDate?: number;
    toDate?: number;
    startPage?: number;
    pageSize?: number;
    maxPages?: number;
    delayMs?: number;
    fetchImpl?: typeof fetch;
    baseUrl?: string;
  },
): Promise<{ transactions: NormalizedTransactionRow[]; pagesFetched: number; truncated: boolean; hasNext: boolean }> {
  const size = Math.min(100, Math.max(1, options.pageSize ?? 50));
  const startPage = Math.max(0, options.startPage ?? 0);
  const maxPages = Math.min(30, Math.max(1, options.maxPages ?? 15));
  const delayMs = options.delayMs ?? 1050;
  const collected: NormalizedTransactionRow[] = [];
  const seen = new Set<string>();
  let page = startPage;
  let pagesFetched = 0;
  let truncated = false;
  let lastHasNext = false;

  while (pagesFetched < maxPages) {
    if (pagesFetched > 0 && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    const data = await mobilletRequest<MobilletTransactionPage>(session, "transactions", {
      query: {
        depositNumber: options.depositNumber,
        page,
        size,
        fromDate: options.fromDate,
        toDate: options.toDate,
      },
      fetchImpl: options.fetchImpl,
      baseUrl: options.baseUrl,
    });
    const elements = Array.isArray(data.elements) ? data.elements : [];
    for (const row of elements) {
      const normalized = normalizeMobilletTransaction(row, options.depositNumber, options.accountHint);
      if (normalized && !seen.has(normalized.external_ref)) {
        seen.add(normalized.external_ref);
        collected.push(normalized);
      }
    }
    page++;
    pagesFetched++;
    const hasMore = data.hasNext === true && elements.length > 0;
    lastHasNext = hasMore;
    if (!hasMore) break;
    if (pagesFetched >= maxPages) truncated = true;
  }

  return { transactions: collected, pagesFetched, truncated, hasNext: lastHasNext };
}

export async function fetchMobilletSyncViaGateway(
  session: MobilletSession,
  options: {
    depositNumber?: string;
    fromDate?: number;
    toDate?: number;
    pageSize?: number;
    maxPages?: number;
    fetchImpl?: typeof fetch;
    baseUrl?: string;
  } = {},
): Promise<{
  deposits: MobilletDeposit[];
  balances: MobilletBalanceRecord[];
  transactions: NormalizedTransactionRow[];
  pagesFetched: number;
  truncated: boolean;
}> {
  const baseUrl = options.baseUrl ?? getMobilletBaseUrl();
  const parsedBase = new URL(baseUrl);
  const baseOrigin = parsedBase.origin;
  const defaultOrigin = new URL(DEFAULT_MOBILLET_BASE_URL).origin;
  const isLocalHost = parsedBase.hostname === "localhost" || parsedBase.hostname === "127.0.0.1";
  if (parsedBase.protocol !== "https:" && !isLocalHost) {
    throw new MobilletError("آدرس گیت‌وی موبایلت باید با HTTPS امن تنظیم شود.", 503, "INSECURE_GATEWAY");
  }
  if (baseOrigin === defaultOrigin) {
    throw new MobilletError("sync-range only runs against a configured read-only gateway", 400);
  }
  if (!session.accessToken) {
    throw new MobilletError("ابتدا به موبایلت وارد شوید.", 401);
  }

  const url = new URL("sync-range", baseUrl);
  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-language": "fa-IR",
    "content-type": "application/json",
    origin: "https://app.sb24.com",
    referer: "https://app.sb24.com/",
    appVersion: "5080200000",
    platform: "PWA",
    deviceUid: session.deviceUid,
    authorization: `Bearer ${session.accessToken}`,
    connection: "close",
  };
  const bridgeSecret = process.env.MOBILLET_BRIDGE_SECRET?.trim();
  if (bridgeSecret) headers["x-bridge-key"] = bridgeSecret;
  const cookies = session.cookies ?? {};
  if (Object.keys(cookies).length) {
    headers.cookie = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const startedAt = Date.now();
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        depositNumber: options.depositNumber,
        fromDate: options.fromDate,
        toDate: options.toDate,
        pageSize: Math.min(100, Math.max(1, options.pageSize ?? 50)),
        maxPages: Math.min(20, Math.max(1, options.maxPages ?? 15)),
      }),
      signal: AbortSignal.timeout(50000),
      redirect: "error",
    });
  } catch (err) {
    const errObj = err as { name?: string; cause?: { code?: string } };
    console.error("mobillet_fetch_error", {
      route: "sync-range",
      method: "POST",
      ms: Date.now() - startedAt,
      name: errObj?.name ?? "Error",
      code: errObj?.cause?.code ?? null,
    });
    throw new MobilletError("اتصال به سرور موبایلت برقرار نشد.", 502);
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

  let data: {
    status?: { code?: number };
    deposits?: MobilletDeposit[];
    byDeposit?: Array<{ depositNumber?: string; elements?: MobilletTransactionElement[] }>;
    pagesFetched?: number;
    truncated?: boolean;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    throw new MobilletError("پاسخ غیرمنتظره از سرور موبایلت دریافت شد.", 502);
  }

  const code = data?.status?.code;
  if (typeof code !== "number") {
    throw new MobilletError("پاسخ بانک فاقد کد وضعیت عددی است.", 502);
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
    throw new MobilletError(`درخواست توسط سرور بانک رد شد (کد ${code}).`, res.ok ? 422 : 502, code);
  }

  const deposits = Array.isArray(data.deposits) ? data.deposits : [];
  const reportedAt = new Date().toISOString();
  const balances = deposits
    .map((deposit) => extractMobilletBalance(deposit, reportedAt))
    .filter((item): item is MobilletBalanceRecord => item !== null);
  const hintByDeposit = new Map(balances.map((b) => [b.deposit_number, b.account_hint]));

  const collected: NormalizedTransactionRow[] = [];
  const seen = new Set<string>();
  for (const group of Array.isArray(data.byDeposit) ? data.byDeposit : []) {
    const depNum = group.depositNumber;
    const hint = depNum ? hintByDeposit.get(depNum) : undefined;
    for (const el of Array.isArray(group.elements) ? group.elements : []) {
      const normalized = normalizeMobilletTransaction(el, depNum, hint);
      if (normalized && !seen.has(normalized.external_ref)) {
        seen.add(normalized.external_ref);
        collected.push(normalized);
      }
    }
  }

  return {
    deposits,
    balances,
    transactions: collected,
    pagesFetched: Number(data.pagesFetched ?? 0),
    truncated: data.truncated === true,
  };
}
