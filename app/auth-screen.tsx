"use client";

import { ArrowLeft, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { isNativeAndroidApp } from "../lib/android-sms";
import { completeNativeAuth, nativeAuthRedirectUrl } from "../lib/native-auth";
import { supabase } from "../lib/supabase";
import { getAuthRedirectUrl } from "../lib/site-url";

function BrandMark() {
  return <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>;
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
      <path fill="#4285F4" d="M23.49 12.27c0-.85-.07-1.67-.22-2.45H12v4.64h6.44a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.27-2.09 3.57-5.17 3.57-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.92-2.91l-3.87-3.01c-1.07.72-2.44 1.14-4.05 1.14-3.13 0-5.78-2.11-6.73-4.96h-4v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.26a7.25 7.25 0 0 1 0-4.52v-3.1h-4a12 12 0 0 0 0 10.72Z" />
      <path fill="#EA4335" d="M12 4.78c1.76 0 3.34.6 4.58 1.79L20 3.14A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.27 6.64l4 3.1C6.22 6.89 8.87 4.78 12 4.78Z" />
    </svg>
  );
}

const emptySubscribe = () => () => {};
const isTestHostname = () => {
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || (host.endsWith(".vercel.app") && host !== "selfmali.vercel.app");
};

export function AuthScreen({ onTestMobillet }: { onTestMobillet?: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [resending, setResending] = useState(false);
  const showMobilletTest = useSyncExternalStore(emptySubscribe, isTestHostname, () => false);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    let handledUrl: string | null = null;
    let urlListener: { remove: () => Promise<void> } | null = null;
    let resumeListener: { remove: () => Promise<void> } | null = null;

    async function handleCallback(url: string) {
      if (!url.startsWith(nativeAuthRedirectUrl) || url === handledUrl) return;
      handledUrl = url;
      try {
        await Browser.close().catch(() => undefined);
        const { error } = await completeNativeAuth(url);
        if (error) throw error;
      } catch {
        setMessage({ type: "error", text: "ورود گوگل کامل نشد. دوباره تلاش کن." });
        setGoogleLoading(false);
      }
    }

    void App.addListener("appUrlOpen", ({ url }) => void handleCallback(url)).then((listener) => { urlListener = listener; });
    void App.addListener("resume", () => setGoogleLoading(false)).then((listener) => { resumeListener = listener; });
    void App.getLaunchUrl().then((result) => { if (result?.url) void handleCallback(result.url); });

    return () => {
      void urlListener?.remove();
      void resumeListener?.remove();
    };
  }, []);

  function authRedirectUrl() {
    return isNativeAndroidApp() ? nativeAuthRedirectUrl : getAuthRedirectUrl();
  }

  async function signInWithGoogle() {
    setGoogleLoading(true);
    setMessage(null);

    const nativeAndroid = isNativeAndroidApp();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: nativeAndroid ? nativeAuthRedirectUrl : getAuthRedirectUrl(),
        skipBrowserRedirect: nativeAndroid,
      },
    });

    if (error) {
      setMessage({ type: "error", text: "اتصال به گوگل انجام نشد. چند لحظه دیگر دوباره امتحان کن." });
      setGoogleLoading(false);
    } else if (nativeAndroid && data.url) {
      try {
        await Browser.open({ url: data.url });
      } catch {
        setMessage({ type: "error", text: "مرورگر امن برای ورود گوگل باز نشد." });
        setGoogleLoading(false);
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    if (mode === "signup" && password !== confirmPassword) {
      setMessage({ type: "error", text: "تکرار رمز عبور با رمز واردشده یکسان نیست." });
      return;
    }

    setLoading(true);
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: authRedirectUrl(),
        },
      });
      if (error) {
        setMessage({ type: "error", text: error.message });
      } else if (!data.session) {
        setPendingEmail(email.trim());
        setPassword("");
        setConfirmPassword("");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error?.code === "email_not_confirmed") {
        setMessage({ type: "error", text: "ایمیل هنوز تأیید نشده؛ صندوق ورودی و پوشه Spam را بررسی کن." });
      } else if (error) {
        setMessage({ type: "error", text: "ایمیل یا رمز درست نیست. اگر حساب را با گوگل ساخته‌ای، یک‌بار با گوگل وارد شو و از بخش حساب برایش رمز بساز." });
      }
    }
    setLoading(false);
  }

  async function resendConfirmation() {
    if (!pendingEmail) return;
    setResending(true);
    setMessage(null);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: pendingEmail,
      options: { emailRedirectTo: authRedirectUrl() },
    });
    setMessage(error
      ? { type: "error", text: "ارسال دوباره انجام نشد. یک دقیقه صبر کن و دوباره امتحان کن." }
      : { type: "success", text: "درخواست ارسال دوباره ثبت شد؛ صندوق ورودی و پوشه Spam را بررسی کن." });
    setResending(false);
  }

  function changeMode(nextMode: "login" | "signup") {
    setMode(nextMode);
    setPendingEmail("");
    setConfirmPassword("");
    setMessage(null);
  }

  return (
    <div className="auth-page" dir="rtl">
      <section className="auth-visual" aria-label="دارایی‌بان">
        <div className="auth-orbit" aria-hidden="true" />
        <div className="auth-wordmark">
          <BrandMark />
          <span>دارایی‌بان</span>
        </div>

        <div className="auth-pitch">
          <div className="auth-pill">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M12 0C13.5 8.4 15.6 10.5 24 12 15.6 13.5 13.5 15.6 12 24 10.5 15.6 8.4 13.5 0 12 8.4 10.5 10.5 8.4 12 0" />
            </svg>
            دستیار مالی فارسی
          </div>
          <h1>پول‌هایت را<br />واضح‌تر ببین.</h1>
          <p>تراکنش‌ها، بدهی‌ها، بودجه و دارایی‌هایت در یک فضای امن و مرتب.</p>

          <div className="auth-growth" aria-label="رشد دارایی این ماه">
            <div className="auth-growth-head">
              <span>رشد دارایی این ماه</span>
              <bdi dir="ltr">+۸٫۲٪</bdi>
            </div>
            <svg className="auth-graph" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="authWash" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#e0ebff" stopOpacity="0.76" />
                  <stop offset="0.46" stopColor="#a6baff" stopOpacity="0.35" />
                  <stop offset="1" stopColor="#7985ff" stopOpacity="0" />
                </linearGradient>
                <filter id="authGlow" x="-30%" y="-100%" height="300%" width="160%">
                  <feGaussianBlur stdDeviation="6" />
                </filter>
                <path id="authCurve" d="M4 103 C78 60 93 104 159 74 S244 87 309 57 S374 63 451 40 S548 19 590 9" />
              </defs>
              <path d="M4 103 C78 60 93 104 159 74 S244 87 309 57 S374 63 451 40 S548 19 590 9 V120H4Z" fill="url(#authWash)" />
              <g fill="none" stroke="white" strokeLinecap="round">
                <use href="#authCurve" strokeWidth="7" filter="url(#authGlow)" opacity="0.54" />
                <use href="#authCurve" strokeWidth="3.2" />
              </g>
              <circle cx="590" cy="9" r="15" fill="white" opacity="0.84" filter="url(#authGlow)" />
              <circle cx="590" cy="9" r="7.8" fill="white" />
            </svg>
          </div>
        </div>

        <div className="auth-privacy">
          <ShieldCheck size={20} />
          <span>اطلاعات هر حساب کاملاً جدا و با امنیت بالا نگهداری می‌شود.</span>
        </div>
      </section>

      <main className="auth-form-side">
        <div className="auth-form-wrap">
          <p className="auth-kicker">{mode === "login" ? "خوش برگشتی" : "شروع مدیریت مالی"}</p>
          <h2>{mode === "login" ? "وارد حساب خودت شو" : "حساب رایگان بساز"}</h2>
          <p className="auth-subtitle">
            {mode === "login" ? "برای دیدن داشبورد مالی، اطلاعاتت را وارد کن." : "کمتر از یک دقیقه تا داشبورد شخصی تو مانده."}
          </p>

          <div className="auth-tabs" role="tablist" aria-label="ورود یا ثبت‌نام">
            <button className={mode === "login" ? "active" : ""} role="tab" aria-selected={mode === "login"} onClick={() => changeMode("login")} type="button">ورود</button>
            <button className={mode === "signup" ? "active" : ""} role="tab" aria-selected={mode === "signup"} onClick={() => changeMode("signup")} type="button">ثبت‌نام</button>
          </div>

          <button className="auth-google" disabled={googleLoading || loading} onClick={() => void signInWithGoogle()} type="button">
            <GoogleIcon />
            <span>{googleLoading ? "در حال اتصال به گوگل..." : "ادامه با حساب گوگل"}</span>
          </button>

          <div className="auth-divider">یا با ایمیل</div>

          {pendingEmail && mode === "signup" ? (
            <section className="auth-confirmation" role="status" aria-live="polite">
              <div className="auth-confirmation-icon"><CheckCircle2 size={28} /></div>
              <h3>ایمیلت را بررسی کن</h3>
              <p>اگر این ایمیل تازه باشد، لینک تأیید تا چند دقیقه دیگر برای <strong dir="ltr">{pendingEmail}</strong> می‌رسد.</p>
              <small>پوشه Spam یا Promotions را هم ببین. اگر قبلاً با همین ایمیل از گوگل وارد شده‌ای، با گوگل وارد شو و داخل حساب برایش رمز بساز.</small>
              {message && <div className={`auth-message ${message.type}`}>{message.text}</div>}
              <button className="auth-resend" disabled={resending} onClick={() => void resendConfirmation()} type="button">
                <RefreshCw className={resending ? "spin" : ""} size={17} />
                {resending ? "در حال ارسال..." : "ارسال دوباره ایمیل تأیید"}
              </button>
              <button className="auth-back-login" onClick={() => changeMode("login")} type="button">
                بعد از تأیید، ورود به حساب <ArrowLeft size={17} />
              </button>
            </section>
          ) : (
            <form className="auth-form" onSubmit={submit}>
              {mode === "signup" && (
                <label>
                  <span>نام و نام خانوادگی</span>
                  <div className="field-wrap">
                    <UserRound size={19} />
                    <input value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="نام و نام خانوادگی" maxLength={70} required />
                  </div>
                </label>
              )}
              <label>
                <span>ایمیل</span>
                <div className="field-wrap">
                  <Mail size={19} />
                  <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="example@email.com" dir="ltr" required />
                </div>
              </label>
              <label>
                <span>رمز عبور</span>
                <div className="field-wrap">
                  <LockKeyhole size={19} />
                  <input type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="حداقل ۸ کاراکتر" dir="ltr" required />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"} aria-pressed={showPassword}>
                    {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </div>
              </label>
              {mode === "signup" && (
                <label>
                  <span>تکرار رمز عبور</span>
                  <div className="field-wrap">
                    <LockKeyhole size={19} />
                    <input type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="تکرار رمز عبور" dir="ltr" required />
                  </div>
                </label>
              )}

              {message && <div className={`auth-message ${message.type}`} role="alert">{message.text}</div>}

              <button className="auth-submit" disabled={loading || googleLoading} type="submit">
                <span>{loading ? "کمی صبر کن..." : mode === "login" ? "ورود به دارایی‌بان" : "ساخت حساب"}</span>
                {!loading && <ArrowLeft size={20} />}
              </button>
            </form>
          )}

          <p className="auth-terms">با ورود یا ساخت حساب، نگهداری امن و شخصی اطلاعات مالی خودت را می‌پذیری.</p>
          {showMobilletTest && onTestMobillet && (
            <button className="auth-test-btn" onClick={onTestMobillet} type="button">
              ورود آزمایشی (فقط تست موبایلت سامان)
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
