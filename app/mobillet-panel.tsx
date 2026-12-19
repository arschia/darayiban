"use client";

import { Landmark, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { isNativeAndroidApp } from "../lib/android-sms";

type MobilletStatus = {
  loggedIn: boolean;
  state: "logged_out" | "expired" | "otp_required" | "authenticated" | "password_change_required";
  deviceVerificationRequired: boolean;
  proxyConfigured: boolean;
};

type Deposit = {
  number?: string;
  title?: string;
  type?: string;
  balance?: number;
};

type SyncedTransaction = {
  external_ref: string;
  type: "deposit" | "withdrawal";
  amount: number;
  description: string | null;
  transaction_time: string;
};

export function MobilletPanel({
  userId,
  onSynced,
  testMode = false,
}: {
  userId?: string;
  onSynced: () => Promise<void>;
  testMode?: boolean;
}) {
  const [status, setStatus] = useState<MobilletStatus | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [selectedDeposit, setSelectedDeposit] = useState("");
  const [previewRows, setPreviewRows] = useState<SyncedTransaction[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const headers = await authHeaders();
      if (!headers.Authorization) return;
      const res = await fetch("/api/mobillet", { method: "GET", headers });
      if (!res.ok) return;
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
  }, [authHeaders]);

  useEffect(() => {
    if (isNativeAndroidApp()) return;
    const id = window.setTimeout(() => {
      void loadStatus();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadStatus]);

  if (isNativeAndroidApp()) return null;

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
      setMessage({ type: "success", text: "دستگاه تایید شد. حالا می‌توانی تراکنش‌ها را همگام‌سازی کنی." });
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
      const data = await callApi({
        action: "transactions",
        depositNumber: selectedDeposit,
        page: 0,
        size: 50,
      });
      const rows = (Array.isArray(data.transactions) ? data.transactions : []) as SyncedTransaction[];
      if (!rows.length) {
        setPreviewRows([]);
        setMessage({ type: "success", text: "تراکنش جدیدی برای این حساب برگردانده نشد." });
        return;
      }
      if (testMode || !userId) {
        setPreviewRows(rows);
        setMessage({
          type: "success",
          text: `${rows.length.toLocaleString("fa-IR")} تراکنش خوانده شد (حالت تست: فقط نمایش، بدون ذخیره در دیتابیس).`,
        });
        return;
      }
      const { error } = await supabase
        .from("transactions")
        .upsert(
          rows.map((row) => ({ ...row, user_id: userId })),
          { onConflict: "user_id,external_ref", ignoreDuplicates: true },
        );
      if (error) throw new Error("ذخیره تراکنش‌ها در دیتابیس انجام نشد.");
      await onSynced();
      setMessage({
        type: "success",
        text: `${rows.length.toLocaleString("fa-IR")} تراکنش از موبایلت بررسی و بدون تکرار همگام‌سازی شد.`,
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

  return (
    <article className="panel lesson-card" style={{ marginTop: "1rem" }}>
      <span><Landmark size={18} /></span>
      <div style={{ width: "100%" }}>
        <h2>اتصال موبایلت سامان (فقط‌خواندنی)</h2>
        <p>
          فقط برای خواندن لیست حساب‌ها و تراکنش‌ها است؛ هیچ ابزار انتقال وجهی وجود ندارد و رمز عبور ذخیره نمی‌شود.
          {status && !status.proxyConfigured ? " در محیط Vercel، اگر بانک اتصال مستقیم را محدود کند، آدرس پل ایرانی را در MOBILLET_BASE_URL تنظیم کن." : ""}
        </p>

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

        {status?.state === "otp_required" ? (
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
          <div className="data-form" style={{ maxWidth: "460px", marginTop: "0.75rem" }}>
            {deposits.length > 0 && (
              <select value={selectedDeposit} onChange={(event) => setSelectedDeposit(event.target.value)}>
                {deposits.map((item) => (
                  <option key={item.number} value={item.number}>
                    {item.title ? `${item.title} — ` : ""}{item.number}
                  </option>
                ))}
              </select>
            )}
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <button className="primary-button small" disabled={busy || !selectedDeposit} onClick={() => void handleSync()} type="button">
                <RefreshCw size={16} />
                {busy ? "در حال همگام‌سازی..." : "همگام‌سازی ۵۰ تراکنش اخیر"}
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
              {busy ? "در حال اتصال..." : "ورود فقط‌خواندنی به موبایلت"}
            </button>
          </form>
        )}

        {previewRows.length > 0 && (
          <div style={{ display: "grid", gap: "0.5rem", marginTop: "1rem" }}>
            {previewRows.slice(0, 20).map((row) => (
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
