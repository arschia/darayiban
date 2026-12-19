import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  MOBILLET_APP_VERSION,
  MOBILLET_COOKIE_NAME,
  MobilletError,
  MobilletSession,
  configureMobillet,
  createEmptySession,
  decodeSessionCookie,
  encodeSessionCookie,
  getSessionState,
  mobilletRequest,
  normalizeDigits,
  normalizeMobilletTransaction,
  sealPassword,
} from "../../../lib/mobillet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("login"),
    username: z.string().min(1),
    password: z.string().min(1),
  }),
  z.object({ action: z.literal("request_otp") }),
  z.object({ action: z.literal("otp"), code: z.string().min(4).max(10) }),
  z.object({ action: z.literal("accounts") }),
  z.object({
    action: z.literal("transactions"),
    depositNumber: z.string().min(1),
    page: z.number().int().min(0).default(0),
    size: z.number().int().min(1).max(100).default(30),
  }),
  z.object({ action: z.literal("logout") }),
]);

function setCookie(response: NextResponse, session: MobilletSession | null) {
  if (!session) {
    response.cookies.delete({ name: MOBILLET_COOKIE_NAME, path: "/api/mobillet" });
    return;
  }
  response.cookies.set({
    name: MOBILLET_COOKIE_NAME,
    value: encodeSessionCookie(session),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/mobillet",
    maxAge: 60 * 60 * 24,
  });
}

export async function GET(request: NextRequest) {
  const session = decodeSessionCookie(request.cookies.get(MOBILLET_COOKIE_NAME)?.value);
  return NextResponse.json({
    ok: true,
    readOnly: true,
    proxyConfigured: Boolean(process.env.MOBILLET_BASE_URL?.trim()),
    ...getSessionState(session),
  });
}

export async function POST(request: NextRequest) {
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

  const input = parsed.data;
  if (input.action === "logout") {
    const res = NextResponse.json({ ok: true, state: "logged_out" });
    setCookie(res, null);
    return res;
  }

  const session = decodeSessionCookie(request.cookies.get(MOBILLET_COOKIE_NAME)?.value) ?? createEmptySession();

  try {
    if (input.action === "login") {
      delete session.accessToken;
      delete session.trustedDevice;
      delete session.shouldChangePassword;
      delete session.expiresAt;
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
      session.accessToken = data.accessToken;
      session.trustedDevice = data.trustedDevice;
      session.shouldChangePassword = data.shouldChangePassword;
      if (Number.isFinite(data.tokenExpiration)) session.expiresAt = data.tokenExpiration;
      const res = NextResponse.json({ ok: true, ...getSessionState(session) });
      setCookie(res, session);
      return res;
    }

    if (input.action === "request_otp") {
      await mobilletRequest(session, "verification/generate-code", {
        method: "POST",
        body: { reason: "VERIFY_MOBILE_NUMBER" },
      });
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
      const data = await mobilletRequest<{ deposits?: unknown[] }>(session, "account/deposits");
      const res = NextResponse.json({
        ok: true,
        deposits: Array.isArray(data.deposits) ? data.deposits : [],
      });
      setCookie(res, session);
      return res;
    }

    if (input.action === "transactions") {
      const data = await mobilletRequest<{ elements?: Array<Record<string, unknown>> }>(session, "transactions", {
        query: {
          depositNumber: input.depositNumber,
          page: input.page,
          size: input.size,
        },
      });
      const elements = Array.isArray(data.elements) ? data.elements : [];
      const transactions = elements
        .map((row) => normalizeMobilletTransaction(row, input.depositNumber))
        .filter((row): row is NonNullable<typeof row> => row !== null);
      const res = NextResponse.json({
        ok: true,
        depositNumber: input.depositNumber,
        count: transactions.length,
        transactions,
      });
      setCookie(res, session);
      return res;
    }

    return NextResponse.json({ ok: false, error: "عملیات پشتیبانی نمی‌شود." }, { status: 400 });
  } catch (error) {
    const status = error instanceof MobilletError ? error.status : 500;
    const message = error instanceof Error ? error.message : "خطای نامشخص";
    const res = NextResponse.json(
      { ok: false, error: message, code: error instanceof MobilletError ? error.code : undefined },
      { status },
    );
    if (status === 401) setCookie(res, null);
    else setCookie(res, session);
    return res;
  }
}
