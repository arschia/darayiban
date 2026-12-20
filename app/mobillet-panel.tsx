"use client";

import { Check, Copy, Landmark, LogOut, RefreshCw, ShieldCheck, Terminal } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { isNativeAndroidApp } from "../lib/android-sms";
import { dateTime, money, persianMonthKey, tomanValue } from "./finance-types";

type MobilletStatus = {
  loggedIn: boolean;
  state: "logged_out" | "expired" | "otp_required" | "authenticated" | "password_change_required";
  deviceVerificationRequired: boolean;
  proxyConfigured: boolean;
};

type Deposit = {
  number?: string;
  title?: string;
  label?: string;
  balance?: number;
  card?: { pan?: string; securePan?: string };
};

type SyncedTransaction = {
  external_ref: string;
  type: "deposit" | "withdrawal";
  amount: number;
  description: string | null;
  transaction_time: string;
};

type BankBalanceRow = {
  id: string;
  bank_name: string;
  account_hint: string;
  balance: number | string;
  currency: string;
  reported_at: string;
};

type SyncEventRow = {
  id: string;
  status: string;
  error_message: string | null;
  created_at: string;
};

const jalaliMonths = [
  { value: 1, label: "فروردین" },
  { value: 2, label: "اردیبهشت" },
  { value: 3, label: "خرداد" },
  { value: 4, label: "تیر" },
  { value: 5, label: "مرداد" },
  { value: 6, label: "شهریور" },
  { value: 7, label: "مهر" },
  { value: 8, label: "آبان" },
  { value: 9, label: "آذر" },
  { value: 10, label: "دی" },
  { value: 11, label: "بهمن" },
  { value: 12, label: "اسفند" },
];

export function MobilletPanel({
  userId,
  onSynced,
  testMode = false,
}: {
  userId?: string;
  onSynced: () => Promise<void>;
  testMode?: boolean;
}) {
  const [webEnabled, setWebEnabled] = useState(false);
  const [status, setStatus] = useState<MobilletStatus | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [selectedDeposit, setSelectedDeposit] = useState("");
  const [rangeMode, setRangeMode] = useState<"days30" | "month">("month");
  const [selectedMonth, setSelectedMonth] = useState(9);
  const [previewRows, setPreviewRows] = useState<SyncedTransaction[]>([]);
  const [liveBalances, setLiveBalances] = useState<BankBalanceRow[]>([]);
  const [lastSyncEvent, setLastSyncEvent] = useState<SyncEventRow | null>(null);
  const [bridgeToken, setBridgeToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const loadSyncTelemetry = useCallback(async () => {
    if (!userId) return;
    const [balRes, evtRes] = await Promise.all([
      supabase
        .from("bank_balances")
        .select("id,bank_name,account_hint,balance,currency,reported_at")
        .eq("user_id", userId)
        .eq("bank_name", "سامان")
        .order("reported_at", { ascending: false }),
      supabase
        .from("ingest_events")
        .select("id,status,error_message,created_at")
        .eq("user_id", userId)
        .eq("source", "bank_sync")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (!balRes.error && Array.isArray(balRes.data)) {
      setLiveBalances(balRes.data as BankBalanceRow[]);
    }
    if (!evtRes.error && evtRes.data) {
      setLastSyncEvent(evtRes.data as SyncEventRow);
    }
  }, [userId]);

  const loadStatus = useCallback(async () => {
    await loadSyncTelemetry();
    try {
      const headers = await authHeaders();
      if (!headers.Authorization) return;
      const res = await fetch("/api/mobillet", { method: "GET", headers });
      if (res.status === 404) {
        setWebEnabled(false);
        return;
      }
      if (!res.ok) return;
      setWebEnabled(true);
      const data = await res.json();
      setStatus(data);
      if (data.loggedIn) {
        const accRes = await fetch("/api/mobillet", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ action: "accounts" }),
        });
        const accData = await accRes.json();
        if (accRes.ok && Array.isArray(accData.deposits)) {
          setDeposits(accData.deposits);
          const first = accData.deposits.find((item: Deposit) => item.number)?.number ?? "";
          setSelectedDeposit((current) => current || first);
        }
      }
    } catch {
      // Static Capacitor builds do not host /api/mobillet.
    }
  }, [authHeaders, loadSyncTelemetry]);

  useEffect(() => {
    if (isNativeAndroidApp()) return;
    const id = window.setTimeout(() => {
      void loadStatus();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadStatus]);

  if (isNativeAndroidApp()) return null;

  const currentPersianYear = Number(persianMonthKey(new Date()).split("-")[0]) || 1405;
  const activeDeposit = deposits.find((item) => item.number === selectedDeposit);
  const activeDepositBalanceIrr = typeof activeDeposit?.balance === "number" ? activeDeposit.balance : null;

  async function callApi(payload: Record<string, unknown>) {
    const headers = await authHeaders();
    if (!headers.Authorization) {
      throw new Error("ابتدا باید با حساب دارایی‌بان (ایمیل یا گوگل) وارد شوید.");
    }
    const res = await fetch("/api/mobillet", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({ ok: false, error: "پاسخ نامعتبر از سرور." }));
    if (!res.ok || !data.ok) {
      throw new Error(typeof data.error === "string" ? data.error : "درخواست انجام نشد.");
    }
    return data;
  }

  async function createBridgeToken() {
    if (!userId) return;
    setBusy(true);
    setMessage(null);
    try {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      const token = `db_sync_${Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
      const { error } = await supabase
        .from("automation_tokens")
        .insert({ user_id: userId, label: "Mobillet Bridge", token_hash: tokenHash });
      if (error) throw new Error("ساخت توکن پل بانکی انجام نشد.");
      setBridgeToken(token);
      setMessage({ type: "success", text: "توکن اختصاصی پل بانکی ساخته شد؛ همین یک‌بار نمایش داده می‌شود." });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "خطا در ساخت توکن." });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const data = await callApi({ action: "login", username, password });
      setPassword("");
      if (data.deviceVerificationRequired) {
        await callApi({ action: "request_otp" });
        setMessage({ type: "success", text: "کد تایید دستگاه به موبایلت پیامک شد. کد را وارد کن." });
      } else {
        setMessage({ type: "success", text: "ورود به موبایلت (فقط‌خواندنی) انجام شد." });
      }
      await loadStatus();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "ورود ناموفق بود." });
    } finally {
      setBusy(false);
    }
  }

  async function handleOtp(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await callApi({ action: "otp", code: otpCode });
      setOtpCode("");
      setMessage({ type: "success", text: "دستگاه تایید شد. حالا می‌توانی تراکنش‌ها و موجودی را همگام‌سازی کنی." });
      await loadStatus();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "کد تایید رد شد." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSync() {
    if (!selectedDeposit) {
      setMessage({ type: "error", text: "ابتدا یک حساب بانکی انتخاب کن." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const panDigits = (activeDeposit?.card?.pan ?? activeDeposit?.card?.securePan ?? "").replace(/\D/g, "");
      const accountHint = panDigits.length >= 4 ? panDigits.slice(-4) : selectedDeposit;
      const data = await callApi({
        action: "transactions",
        depositNumber: selectedDeposit,
        accountHint,
        size: 50,
        fetchAll: true,
        ...(rangeMode === "month"
          ? { jalaliYear: currentPersianYear, jalaliMonth: selectedMonth }
          : { days: 30 }),
      });
      const rows = (Array.isArray(data.transactions) ? data.transactions : []) as SyncedTransaction[];
      setPreviewRows(rows);
      if (!rows.length) {
        setMessage({ type: "success", text: "در این بازه تراکنش جدیدی پیدا نشد." });
        return;
      }
      if (testMode || !userId) {
        setMessage({
          type: "success",
          text: `${rows.length.toLocaleString("fa-IR")} تراکنش خوانده شد (حالت تست: بدون ذخیره در دیتابیس).`,
        });
        return;
      }
      const { error } = await supabase
        .from("transactions")
        .upsert(
          rows.map((row) => ({ ...row, user_id: userId })),
          { onConflict: "user_id,external_ref", ignoreDuplicates: true },
        );
      if (error) {
        throw new Error("ذخیره در دیتابیس انجام نشد. مطمئن شو مایگریشن ایندکس (D1) روی Supabase اجرا شده باشد.");
      }
      await onSynced();
      await loadSyncTelemetry();
      setMessage({
        type: "success",
        text: `${rows.length.toLocaleString("fa-IR")} تراکنش با موفقیت بررسی و بدون تکرار همگام‌سازی شد.`,
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "همگام‌سازی انجام نشد." });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setMessage(null);
    try {
      await callApi({ action: "logout" });
      setDeposits([]);
      setSelectedDeposit("");
      setPreviewRows([]);
      await loadStatus();
      setMessage({ type: "success", text: "نشست موبایلت پاک شد." });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "خروج انجام نشد." });
    } finally {
      setBusy(false);
    }
  }

  let parsedCounts: Record<string, number> | null = null;
  if (lastSyncEvent?.status === "parsed" && lastSyncEvent.error_message) {
    try {
      parsedCounts = JSON.parse(lastSyncEvent.error_message) as Record<string, number>;
    } catch {
      parsedCounts = null;
    }
  }

  const syncCommand = `npm run bridge:mobillet -- sync --month ${currentPersianYear}/${String(selectedMonth).padStart(2, "0")}`;

  return (
    <article className="panel lesson-card" style={{ marginTop: "1rem" }}>
      <span><Landmark size={18} /></span>
      <div style={{ width: "100%" }}>
        <h2>اتصال خودکار همراه بانک سامان (فقط‌خواندنی)</h2>
        <p>
          تمام درخواست‌ها فقط‌خواندنی هستند و هیچ ابزار انتقال وجهی وجود ندارد. برای اتصال از روی سیستم شخصی با IP ایران از پل محلی استفاده کن.
        </p>

        {userId && (
          <div style={{ display: "grid", gap: "0.65rem", margin: "0.85rem 0", padding: "0.85rem", borderRadius: "12px", background: "rgba(148,163,184,0.1)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", fontSize: "0.88rem" }}>
              <strong>وضعیت همگام‌سازی و موجودی زنده سامان</strong>
              <span style={{ opacity: 0.8 }}>
                {lastSyncEvent ? `آخرین اجرا: ${dateTime(lastSyncEvent.created_at)}` : "هنوز همگام‌سازی ثبت نشده"}
              </span>
            </div>

            {parsedCounts && (
              <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", fontSize: "0.82rem", opacity: 0.9 }}>
                <span>ثبت جدید: {Number(parsedCounts.inserted ?? 0).toLocaleString("fa-IR")}</span>
                <span>لینک به پیامک: {Number(parsedCounts.linked ?? 0).toLocaleString("fa-IR")}</span>
                <span>تکراری ردشده: {Number(parsedCounts.skipped ?? 0).toLocaleString("fa-IR")}</span>
                <span>مبهم: {Number(parsedCounts.ambiguous ?? 0).toLocaleString("fa-IR")}</span>
                <span>موجودی آپدیت‌شده: {Number(parsedCounts.balancesUpdated ?? 0).toLocaleString("fa-IR")}</span>
              </div>
            )}

            {liveBalances.length > 0 && (
              <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                {liveBalances.map((bal) => (
                  <div key={bal.id} style={{ padding: "0.5rem 0.75rem", borderRadius: "10px", background: "rgba(16,185,129,0.12)", fontSize: "0.85rem" }}>
                    <strong>{money(tomanValue(bal.balance, bal.currency))} تومان</strong>
                    <span style={{ marginRight: "0.5rem", opacity: 0.8 }}>
                      {bal.account_hint ? `حساب/کارت ${bal.account_hint}` : "بانک سامان"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "grid", gap: "0.45rem", fontSize: "0.83rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", opacity: 0.9 }}>
                <Terminal size={15} />
                <span>دستور اجرای پل محلی روی کامپیوتر ایران (مثلاً برای ماه آذر):</span>
              </div>
              <div className="endpoint-box">
                <code dir="ltr">{syncCommand}</code>
                <button
                  onClick={() => {
                    void navigator.clipboard.writeText(syncCommand);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  type="button"
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
              {bridgeToken ? (
                <div className="secret-box">
                  <div><small>توکن پل بانکی (فقط همین یک‌بار نمایش داده می‌شود)</small><code dir="ltr">{bridgeToken}</code></div>
                </div>
              ) : (
                <div>
                  <button className="secondary-button small" disabled={busy} onClick={() => void createBridgeToken()} type="button">
                    <ShieldCheck size={15} />
                    ساخت توکن اختصاصی پل بانکی
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {message && (
          <div
            role="status"
            style={{
              margin: "0.75rem 0",
              padding: "0.65rem 0.85rem",
              borderRadius: "10px",
              fontSize: "0.9rem",
              background: message.type === "success" ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)",
              color: message.type === "success" ? "#047857" : "#b91c1c",
            }}
          >
            {message.text}
          </div>
        )}

        {!userId && (
          <div style={{ margin: "0.75rem 0", padding: "0.75rem 0.9rem", borderRadius: "10px", background: "rgba(245,158,11,0.12)", fontSize: "0.88rem" }}>
            برای حفظ امنیت و رمزنگاری کوکی نشست، مسیر وب نیازمند ورود به حساب دارایی‌بان (ایمیل یا گوگل) و تنظیم <code>MOBILLET_COOKIE_SECRET</code> است.
            همچنین می‌توانید بدون نیاز به وب، مستقیم در سیستم خودتان با <code>npm run bridge:mobillet -- login</code> متصل شوید.
          </div>
        )}

        {webEnabled && (
          status?.state === "otp_required" ? (
            <form className="data-form" onSubmit={(event) => void handleOtp(event)} style={{ maxWidth: "360px", marginTop: "0.75rem" }}>
              <input
                dir="ltr"
                inputMode="numeric"
                placeholder="کد پیامکی تایید دستگاه"
                value={otpCode}
                onChange={(event) => setOtpCode(event.target.value)}
                required
              />
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button className="primary-button small" disabled={busy} type="submit">
                  <ShieldCheck size={16} />
                  {busy ? "در حال بررسی..." : "تایید کد OTP"}
                </button>
                <button className="secondary-button small" disabled={busy} onClick={() => void handleLogout()} type="button">
                  انصراف
                </button>
              </div>
            </form>
          ) : status?.loggedIn ? (
            <div className="data-form" style={{ maxWidth: "520px", marginTop: "0.75rem" }}>
              {deposits.length > 0 && (
                <select value={selectedDeposit} onChange={(event) => setSelectedDeposit(event.target.value)}>
                  {deposits.map((item) => (
                    <option key={item.number} value={item.number}>
                      {item.title ? `${item.title} — ` : ""}{item.number}
                    </option>
                  ))}
                </select>
              )}

              {activeDepositBalanceIrr !== null && (
                <div style={{ padding: "0.6rem 0.85rem", borderRadius: "10px", background: "rgba(16,185,129,0.12)", fontSize: "0.9rem" }}>
                  موجودی زنده سپرده: <strong>{money(Math.round(activeDepositBalanceIrr / 10))} تومان</strong>
                </div>
              )}

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <select value={rangeMode} onChange={(event) => setRangeMode(event.target.value as "days30" | "month")}>
                  <option value="month">استخراج کامل یک ماه شمسی</option>
                  <option value="days30">۳۰ روز اخیر</option>
                </select>
                {rangeMode === "month" && (
                  <select value={selectedMonth} onChange={(event) => setSelectedMonth(Number(event.target.value))}>
                    {jalaliMonths.map((m) => (
                      <option key={m.value} value={m.value}>ماه {m.label} {currentPersianYear.toLocaleString("fa-IR")}</option>
                    ))}
                  </select>
                )}
              </div>

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button className="primary-button small" disabled={busy || !selectedDeposit} onClick={() => void handleSync()} type="button">
                  <RefreshCw size={16} />
                  {busy ? "در حال دریافت..." : "دریافت و همگام‌سازی تراکنش‌ها"}
                </button>
                <button className="secondary-button small" disabled={busy} onClick={() => void handleLogout()} type="button">
                  <LogOut size={16} />
                  قطع اتصال
                </button>
              </div>
            </div>
          ) : (
            <form className="data-form" onSubmit={(event) => void handleLogin(event)} style={{ maxWidth: "360px", marginTop: "0.75rem" }}>
              <input
                dir="ltr"
                autoComplete="username"
                placeholder="نام کاربری موبایلت"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
              />
              <input
                dir="ltr"
                type="password"
                autoComplete="current-password"
                placeholder="رمز عبور موبایلت"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button className="primary-button small" disabled={busy} type="submit">
                <ShieldCheck size={16} />
                {busy ? "در حال اتصال..." : "ورود فقط‌خواندنی به موبایلت (توسعه)"}
              </button>
            </form>
          )
        )}

        {previewRows.length > 0 && (
          <div style={{ display: "grid", gap: "0.5rem", marginTop: "1rem" }}>
            {previewRows.slice(0, 30).map((row) => (
              <div
                key={row.external_ref}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                  padding: "0.6rem 0.8rem",
                  borderRadius: "10px",
                  background: "rgba(148,163,184,0.12)",
                  fontSize: "0.85rem",
                }}
              >
                <span>{row.description || "بدون توضیح"}</span>
                <strong style={{ color: row.type === "deposit" ? "#059669" : "#dc2626", whiteSpace: "nowrap" }}>
                  {row.type === "deposit" ? "+" : "-"}{Math.round(row.amount / 10).toLocaleString("fa-IR")} تومان
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
