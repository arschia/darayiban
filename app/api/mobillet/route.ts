import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabase } from "../../../lib/supabase";
import {
  DEFAULT_MOBILLET_BASE_URL,
  MOBILLET_APP_VERSION,
  MOBILLET_COOKIE_NAME,
  MobilletDeposit,
  MobilletError,
  MobilletSession,
  configureMobillet,
  createEmptySession,
  decodeSessionCookie,
  encodeSessionCookie,
  extractMobilletBalance,
  fetchMobilletSyncViaGateway,
  fetchMobilletTransactionsRange,
  getMobilletBaseUrl,
  getSessionState,
  isMobilletWebEnabled,
  jalaliMonthToEpochRange,
  mobilletRequest,
  normalizeDigits,
  redactSecrets,
  requireCookieSecretKey,
  sealPassword,
} from "../../../lib/mobillet";
import {
  checkRateLimit,
  clearLoginFailures,
  isLoginLockedOut,
  recordLoginFailure,
  sharedRateLimitStore,
} from "../../../lib/mobillet-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60;
const DEVICE_COOKIE_NAME = "darayiban_mobillet_device";
const DEVICE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 90;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("login"),
    username: z.string().min(1).max(128),
    password: z.string().min(1).max(256),
  }),
  z.object({ action: z.literal("request_otp") }),
  z.object({ action: z.literal("otp"), code: z.string().min(4).max(10) }),
  z.object({ action: z.literal("accounts") }),
  z.object({
    action: z.literal("transactions"),
    depositNumber: z.string().min(1).max(64),
    accountHint: z.string().max(64).optional(),
    page: z.number().int().min(0).max(50).default(0),
    size: z.number().int().min(1).max(100).default(50),
    jalaliYear: z.number().int().min(1380).max(1500).optional(),
    jalaliMonth: z.number().int().min(1).max(12).optional(),
    days: z.number().int().min(1).max(365).optional(),
    fetchAll: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("sync"),
    depositNumber: z.string().min(1).max(64).optional(),
    jalaliYear: z.number().int().min(1380).max(1500).optional(),
    jalaliMonth: z.number().int().min(1).max(12).optional(),
    days: z.number().int().min(1).max(365).optional(),
  }),
  z.object({ action: z.literal("logout") }),
]);

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

async function authenticateRequest(request: NextRequest): Promise<{ userId: string } | NextResponse> {
  const authHeader = request.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return NextResponse.json({ ok: false, error: "ابتدا وارد حساب کاربری دارایی‌بان شوید." }, { status: 401 });
  }
  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data?.user?.id) {
    return NextResponse.json({ ok: false, error: "نشست کاربری نامعتبر یا منقضی است." }, { status: 401 });
  }
  return { userId: data.user.id };
}

function getPersistedDeviceUid(request: NextRequest): string | undefined {
  const raw = request.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim();
  return raw && UUID_PATTERN.test(raw) ? raw : undefined;
}

function setCookie(response: NextResponse, session: MobilletSession | null, persistedDeviceUid?: string) {
  const deviceUid = session?.deviceUid ?? persistedDeviceUid;
  if (deviceUid && UUID_PATTERN.test(deviceUid)) {
    response.cookies.set({
      name: DEVICE_COOKIE_NAME,
      value: deviceUid,
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/api/mobillet",
      maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS,
    });
  }
  if (!session) {
    response.cookies.delete({ name: MOBILLET_COOKIE_NAME, path: "/api/mobillet" });
    return;
  }
  response.cookies.set({
    name: MOBILLET_COOKIE_NAME,
    value: encodeSessionCookie(session),
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/api/mobillet",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}

export async function GET(request: NextRequest) {
  if (!isMobilletWebEnabled()) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const auth = await authenticateRequest(request);
  if (auth instanceof NextResponse) return auth;

  const ip = clientIp(request);
  if (!checkRateLimit(sharedRateLimitStore, [`user:${auth.userId}`, `ip:${ip}`])) {
    return NextResponse.json({ ok: false, error: "تعداد درخواست‌ها زیاد است؛ کمی بعد تلاش کنید." }, { status: 429 });
  }

  try {
    requireCookieSecretKey();
    const session = decodeSessionCookie(request.cookies.get(MOBILLET_COOKIE_NAME)?.value);
    return NextResponse.json({
      ok: true,
      readOnly: true,
      proxyConfigured: Boolean(process.env.MOBILLET_BASE_URL?.trim()),
      ...getSessionState(session),
    });
  } catch (error) {
    const status = error instanceof MobilletError ? error.status : 500;
    const message = error instanceof Error ? redactSecrets(error.message) : "خطای پیکربندی";
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function POST(request: NextRequest) {
  if (!isMobilletWebEnabled()) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const auth = await authenticateRequest(request);
  if (auth instanceof NextResponse) return auth;

  const ip = clientIp(request);
  const rateKeys = [`user:${auth.userId}`, `ip:${ip}`];
  if (!checkRateLimit(sharedRateLimitStore, rateKeys)) {
    return NextResponse.json({ ok: false, error: "تعداد درخواست‌ها زیاد است؛ کمی بعد تلاش کنید." }, { status: 429 });
  }

  try {
    requireCookieSecretKey();
  } catch (error) {
    const status = error instanceof MobilletError ? error.status : 503;
    const message = error instanceof Error ? redactSecrets(error.message) : "خطای پیکربندی";
    return NextResponse.json({ ok: false, error: message }, { status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست JSON نامعتبر است." }, { status: 400 });
  }

  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "عملیات مجاز نیست یا ورودی ناقص است." }, { status: 400 });
  }

  const persistedDeviceUid = getPersistedDeviceUid(request);
  const input = parsed.data;
  if (input.action === "logout") {
    const res = NextResponse.json({ ok: true, state: "logged_out" });
    setCookie(res, null, persistedDeviceUid);
    return res;
  }

  if (input.action === "login" && isLoginLockedOut(sharedRateLimitStore, rateKeys)) {
    return NextResponse.json(
      { ok: false, error: "به دلیل ۳ تلاش ناموفق ورود در یک ساعت اخیر، ورود موقتاً مسدود شد." },
      { status: 429 },
    );
  }

  const decodedSession = decodeSessionCookie(request.cookies.get(MOBILLET_COOKIE_NAME)?.value);
  const session: MobilletSession = decodedSession ?? {
    ...createEmptySession(),
    ...(persistedDeviceUid ? { deviceUid: persistedDeviceUid } : {}),
  };

  try {
    if (input.action === "login") {
      delete session.accessToken;
      delete session.trustedDevice;
      delete session.shouldChangePassword;
      delete session.expiresAt;
      try {
        await configureMobillet(session);
        if (!session.encryption) throw new MobilletError("کلید رمزنگاری آماده نیست.", 500);
        const data = await mobilletRequest<{
          accessToken?: string;
          trustedDevice?: boolean;
          shouldChangePassword?: boolean;
          tokenExpiration?: number;
        }>(session, "user/login", {
          method: "POST",
          auth: false,
          body: {
            username: normalizeDigits(input.username.trim()),
            password: sealPassword(
              normalizeDigits(input.password),
              session.encryption.publicKey,
              session.encryption.secret,
            ),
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
        if (!data.accessToken) throw new MobilletError("توکن ورود از بانک دریافت نشد.", 502);
        clearLoginFailures(sharedRateLimitStore, rateKeys);
        session.accessToken = data.accessToken;
        session.trustedDevice = data.trustedDevice;
        session.shouldChangePassword = data.shouldChangePassword;
        if (Number.isFinite(data.tokenExpiration)) session.expiresAt = data.tokenExpiration;
        delete session.encryption;
        const res = NextResponse.json({ ok: true, ...getSessionState(session) });
        setCookie(res, session);
        return res;
      } catch (loginError) {
        if (!(loginError instanceof MobilletError) || loginError.status !== 502) {
          recordLoginFailure(sharedRateLimitStore, rateKeys);
        }
        throw loginError;
      }
    }

    if (input.action === "request_otp") {
      try {
        await mobilletRequest(session, "verification/generate-code", {
          method: "POST",
          body: { reason: "VERIFY_MOBILE_NUMBER" },
        });
      } catch (otpError) {
        if (otpError instanceof MobilletError && otpError.code === -400) {
          const res = NextResponse.json(
            {
              ok: false,
              code: -400,
              error: "کد تایید پیامکی همین اواخر ارسال شده است؛ همان کد پیامک‌شده را وارد کن یا ۲ دقیقه صبر کن و دوباره «ارسال مجدد کد» را بزن.",
            },
            { status: 429 },
          );
          setCookie(res, session);
          return res;
        }
        throw otpError;
      }
      const res = NextResponse.json({ ok: true, otpSent: true });
      setCookie(res, session);
      return res;
    }

    if (input.action === "otp") {
      const code = normalizeDigits(input.code.trim());
      if (!/^\d{4,10}$/.test(code)) {
        return NextResponse.json({ ok: false, error: "کد تایید نامعتبر است." }, { status: 400 });
      }
      await mobilletRequest(session, "user/verify-mobile", {
        method: "POST",
        body: { verificationCode: code, reason: "VERIFY_MOBILE_NUMBER" },
      });
      session.trustedDevice = true;
      const res = NextResponse.json({ ok: true, ...getSessionState(session) });
      setCookie(res, session);
      return res;
    }

    if (input.action === "accounts") {
      const data = await mobilletRequest<{ deposits?: MobilletDeposit[] }>(session, "account/deposits");
      const deposits = Array.isArray(data.deposits) ? data.deposits : [];
      const balances = deposits
        .map((deposit) => extractMobilletBalance(deposit))
        .filter((item): item is NonNullable<typeof item> => item !== null);
      const res = NextResponse.json({
        ok: true,
        deposits,
        balances,
      });
      setCookie(res, session);
      return res;
    }

    if (input.action === "transactions") {
      let fromDate: number | undefined;
      let toDate: number | undefined;
      if (input.jalaliYear && input.jalaliMonth) {
        ({ fromDate, toDate } = jalaliMonthToEpochRange(input.jalaliYear, input.jalaliMonth));
      } else if (input.days) {
        const nowSec = Math.floor(Date.now() / 1000);
        fromDate = nowSec - input.days * 86400;
        toDate = nowSec;
      }

      const result = await fetchMobilletTransactionsRange(session, {
        depositNumber: input.depositNumber,
        accountHint: input.accountHint,
        fromDate,
        toDate,
        startPage: input.fetchAll ? 0 : input.page,
        pageSize: input.size,
        maxPages: input.fetchAll ? 10 : 1,
      });
      const res = NextResponse.json({
        ok: true,
        depositNumber: input.depositNumber,
        page: input.fetchAll ? 0 : input.page,
        count: result.transactions.length,
        pagesFetched: result.pagesFetched,
        hasNext: result.hasNext,
        truncated: result.truncated,
        transactions: result.transactions,
      });
      setCookie(res, session);
      return res;
    }

    if (input.action === "sync") {
      let fromDate: number | undefined;
      let toDate: number | undefined;
      if (input.jalaliYear && input.jalaliMonth) {
        ({ fromDate, toDate } = jalaliMonthToEpochRange(input.jalaliYear, input.jalaliMonth));
      } else if (input.days) {
        const nowSec = Math.floor(Date.now() / 1000);
        fromDate = nowSec - input.days * 86400;
        toDate = nowSec;
      }

      const usingGateway =
        new URL(getMobilletBaseUrl()).origin !== new URL(DEFAULT_MOBILLET_BASE_URL).origin;
      if (usingGateway) {
        const synced = await fetchMobilletSyncViaGateway(session, {
          depositNumber: input.depositNumber,
          fromDate,
          toDate,
          pageSize: 100,
          maxPages: 15,
        });
        const res = NextResponse.json({
          ok: true,
          deposits: synced.deposits,
          balances: synced.balances,
          count: synced.transactions.length,
          pagesFetched: synced.pagesFetched,
          truncated: synced.truncated,
          transactions: synced.transactions,
        });
        setCookie(res, session);
        return res;
      }

      const depositsResp = await mobilletRequest<{ deposits?: MobilletDeposit[] }>(session, "account/deposits");
      const deposits = Array.isArray(depositsResp.deposits) ? depositsResp.deposits : [];
      const targetDeposits = input.depositNumber
        ? deposits.filter((dep) => dep.number === input.depositNumber)
        : deposits.filter((dep) => Boolean(dep.number));

      if (input.depositNumber && targetDeposits.length === 0) {
        return NextResponse.json({ ok: false, error: "حساب انتخاب‌شده در موبایلت پیدا نشد." }, { status: 404 });
      }

      const reportedAt = new Date().toISOString();
      const balances = deposits
        .map((deposit) => extractMobilletBalance(deposit, reportedAt))
        .filter((item): item is NonNullable<typeof item> => item !== null);

      const collected: Awaited<ReturnType<typeof fetchMobilletTransactionsRange>>["transactions"] = [];
      const seen = new Set<string>();
      let totalPages = 0;
      let truncated = false;

      for (let i = 0; i < targetDeposits.length; i++) {
        const deposit = targetDeposits[i];
        if (!deposit.number) continue;
        if (i > 0) await new Promise((resolve) => setTimeout(resolve, 1050));
        const bal = extractMobilletBalance(deposit, reportedAt);
        const result = await fetchMobilletTransactionsRange(session, {
          depositNumber: deposit.number,
          accountHint: bal?.account_hint,
          fromDate,
          toDate,
          startPage: 0,
          pageSize: 50,
          maxPages: 15,
          delayMs: 1050,
        });
        totalPages += result.pagesFetched;
        if (result.truncated) truncated = true;
        for (const tx of result.transactions) {
          if (!seen.has(tx.external_ref)) {
            seen.add(tx.external_ref);
            collected.push(tx);
          }
        }
      }

      const res = NextResponse.json({
        ok: true,
        deposits,
        balances,
        count: collected.length,
        pagesFetched: totalPages,
        truncated,
        transactions: collected,
      });
      setCookie(res, session);
      return res;
    }

    return NextResponse.json({ ok: false, error: "عملیات پشتیبانی نمی‌شود." }, { status: 400 });
  } catch (error) {
    const status = error instanceof MobilletError ? error.status : 500;
    const message = error instanceof Error ? redactSecrets(error.message) : "خطای نامشخص";
    console.error("mobillet_route_error", redactSecrets(message));
    const res = NextResponse.json(
      { ok: false, error: message, code: error instanceof MobilletError ? error.code : undefined },
      { status },
    );
    if (status === 401) setCookie(res, null, session.deviceUid);
    else if (status !== 503) setCookie(res, session);
    return res;
  }
}
