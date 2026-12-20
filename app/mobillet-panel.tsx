"use client";

import { Check, Copy, Landmark, LogOut, RefreshCw, ShieldCheck, Terminal } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { bankSyncEndpoint, supabase } from "../lib/supabase";
import {
  applyLearnedMerchants,
  buildLearnedMerchantMap,
  extractMerchantKey,
  isMerchantKeyTag,
  type MerchantLearningCandidate,
} from "../lib/mobillet-format";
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
  currency: "IRR";
  description: string | null;
  from_card: string | null;
  to_card: string | null;
  transaction_time: string;
  category: string;
  tags: string[];
  bank_name: string;
  source: "import";
};

type MobilletBalancePayload = {
  bank_name: string;
  deposit_number: string;
  account_hint: string;
  title?: string;
  balance_irr: number;
  currency: "IRR";
  reported_at: string;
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

const SYNC_BATCH_SIZE = 100;

async function persistViaBankSyncEdge(
  userId: string,
  transactions: SyncedTransaction[],
  balances: MobilletBalancePayload[],
) {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const ephemeralToken = `db_web_${Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ephemeralToken));
  const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");

  const { error: tokenErr } = await supabase
    .from("automation_tokens")
    .insert({
      user_id: userId,
      label: "Web Bank Sync (temp)",
      token_hash: tokenHash,
      scopes: ["bank_sync"],
    });
  if (tokenErr) {
    throw new Error("امکان ثبت امن تراکنش‌ها و موجودی فراهم نشد.");
  }

  try {
    const summary = { inserted: 0, linked: 0, skipped: 0, ambiguous: 0, balancesUpdated: 0 };
    const chunks: SyncedTransaction[][] = [];
    for (let i = 0; i < Math.max(1, transactions.length); i += SYNC_BATCH_SIZE) {
      chunks.push(transactions.slice(i, i + SYNC_BATCH_SIZE));
    }
    for (let i = 0; i < chunks.length; i++) {
      const res = await fetch(bankSyncEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-selfmali-token": ephemeralToken,
        },
        body: JSON.stringify({
          dryRun: false,
          transactions: chunks[i],
          balances: i === 0 ? balances : [],
        }),
      });
      const payload = await res.json().catch(() => ({ ok: false, error: "پاسخ نامعتبر از سرور همگام‌سازی." }));
      if (!res.ok || !payload.ok) {
        throw new Error(typeof payload.error === "string" ? `خطای ثبت اطلاعات (${payload.error})` : "ذخیره اطلاعات بانکی ناموفق بود.");
      }
      summary.inserted += Number(payload.inserted ?? 0);
      summary.linked += Number(payload.linked ?? 0);
      summary.skipped += Number(payload.skipped ?? 0);
      summary.ambiguous += Number(payload.ambiguous ?? 0);
      summary.balancesUpdated += Number(payload.balancesUpdated ?? 0);
    }
    return summary;
  } finally {
    await supabase
      .from("automation_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("token_hash", tokenHash);
  }
}

export function MobilletPanel({
  userId,
  onSynced,
  testMode = false,
}: {
  userId?: string;
  onSynced: () => Promise<void>;
  testMode?: boolean;
}) {
  const defaultPersianYear = Number(persianMonthKey(new Date()).split("-")[0]) || 1405;
  const jalaliYears = [defaultPersianYear, defaultPersianYear - 1, defaultPersianYear - 2];

  const [webEnabled, setWebEnabled] = useState(false);
  const [status, setStatus] = useState<MobilletStatus | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [selectedDeposit, setSelectedDeposit] = useState("__all__");
  const [rangeMode, setRangeMode] = useState<"days30" | "month">("month");
  const [selectedYear, setSelectedYear] = useState(defaultPersianYear);
  const [selectedMonth, setSelectedMonth] = useState(9);
  const [previewRows, setPreviewRows] = useState<SyncedTransaction[]>([]);
  const [liveBalances, setLiveBalances] = useState<BankBalanceRow[]>([]);
  const [lastSyncEvent, setLastSyncEvent] = useState<SyncEventRow | null>(null);
  const [bridgeToken, setBridgeToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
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
          if (accData.deposits.length === 1 && accData.deposits[0]?.number) {
            setSelectedDeposit(accData.deposits[0].number);
          }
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

  const activeDeposit = selectedDeposit === "__all__"
    ? null
    : deposits.find((item) => item.number === selectedDeposit) ?? null;
  const activeDepositBalanceIrr = typeof activeDeposit?.balance === "number" ? activeDeposit.balance : null;
  const totalLiveDepositBalanceIrr = deposits.reduce(
    (sum, item) => sum + (typeof item.balance === "number" && Number.isFinite(item.balance) ? item.balance : 0),
    0,
  );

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
        .insert({ user_id: userId, label: "Mobillet Bridge", token_hash: tokenHash, scopes: ["bank_sync"] });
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
        try {
          await callApi({ action: "request_otp" });
          setMessage({ type: "success", text: "کد تایید پیامکی به موبایلت ارسال شد. کد را در کادر زیر وارد کن." });
        } catch (otpError) {
          setMessage({
            type: "error",
            text: otpError instanceof Error
              ? `ورود انجام شد ولی ارسال خودکار کد OTP خطا داد (${otpError.message}). روی «ارسال مجدد کد» بزن.`
              : "ورود انجام شد ولی ارسال خودکار کد OTP ناموفق بود. روی «ارسال مجدد کد» بزن.",
          });
        }
      } else {
        setMessage({ type: "success", text: "ورود فقط‌خواندنی به موبایلت انجام شد. حالا می‌توانی تراکنش‌ها و موجودی را همگام‌سازی کنی." });
      }
      await loadStatus();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "ورود ناموفق بود." });
    } finally {
      setBusy(false);
    }
  }

  async function handleResendOtp() {
    setBusy(true);
    setMessage(null);
    try {
      await callApi({ action: "request_otp" });
      setMessage({ type: "success", text: "کد تایید پیامکی مجدداً ارسال شد." });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "ارسال مجدد کد انجام نشد." });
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
      setMessage({ type: "success", text: "دستگاه تایید شد! حالا روی دکمه همگام‌سازی بزن تا تراکنش‌ها و موجودی زنده ثبت شوند." });
      await loadStatus();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "کد تایید رد شد." });
    } finally {
      setBusy(false);
    }
  }

  async function callApiWithRetry(payload: Record<string, unknown>) {
    try {
      return await callApi(payload);
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : "";
      // Retry once politely only on transient gateway/network disconnects, never on auth/OTP rejections.
      if (!msg.includes("برقرار نشد")) throw firstErr;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return callApi(payload);
    }
  }

  async function handleSync() {
    setBusy(true);
    setMessage(null);
    setProgressText("در حال دریافت یکپارچه موجودی زنده و تراکنش‌ها از سرور ایران...");
    try {
      const data = await callApiWithRetry({
        action: "sync",
        ...(selectedDeposit && selectedDeposit !== "__all__" ? { depositNumber: selectedDeposit } : {}),
        ...(rangeMode === "month"
          ? { jalaliYear: selectedYear, jalaliMonth: selectedMonth }
          : { days: 30 }),
      });

      const fetchedDeposits = (Array.isArray(data.deposits) ? data.deposits : []) as Deposit[];
      if (fetchedDeposits.length) setDeposits(fetchedDeposits);

      const collected = (Array.isArray(data.transactions) ? data.transactions : []) as SyncedTransaction[];
      const balances = (Array.isArray(data.balances) ? data.balances : []) as MobilletBalancePayload[];
      setPreviewRows(collected);

      if (testMode || !userId) {
        setMessage({
          type: "success",
          text: `${collected.length.toLocaleString("fa-IR")} تراکنش و ${balances.length.toLocaleString("fa-IR")} موجودی خوانده شد (حالت تست).`,
        });
        return;
      }

      setProgressText(`در حال تطبیق نام‌های یادگرفته‌شده و ثبت ${collected.length.toLocaleString("fa-IR")} تراکنش و موجودی زنده...`);
      const { data: existingRows } = await supabase
        .from("transactions")
        .select("id,type,description,category,tags,from_card,to_card,updated_at,transaction_time,external_ref")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .limit(500);
      const learnedMap = buildLearnedMerchantMap(
        (existingRows ?? []) as MerchantLearningCandidate[],
      );
      const { rows: enrichedRows, matchedCount } = applyLearnedMerchants(collected, learnedMap);
      setPreviewRows(enrichedRows);

      const summary = await persistViaBankSyncEdge(userId, enrichedRows, balances);

      // Backfill hidden terminal/card merchant keys on previously cleaned rows that predate learning.
      const existingByRef = new Map(
        (existingRows ?? [])
          .filter((r) => typeof r.external_ref === "string")
          .map((r) => [r.external_ref as string, r]),
      );
      const needsKeyBackfill = enrichedRows.filter((row) => {
        const key = extractMerchantKey(row);
        const existing = existingByRef.get(row.external_ref);
        if (!key || !existing) return false;
        const existingTags = Array.isArray(existing.tags) ? (existing.tags as string[]) : [];
        return !existingTags.some((tag) => isMerchantKeyTag(tag));
      });
      for (let i = 0; i < needsKeyBackfill.length; i += 15) {
        const batch = needsKeyBackfill.slice(i, i + 15);
        await Promise.all(
          batch.map((row) => {
            const existing = existingByRef.get(row.external_ref)!;
            const key = extractMerchantKey(row)!;
            const existingTags = Array.isArray(existing.tags) ? (existing.tags as string[]) : [];
            const nextTags = Array.from(new Set([...existingTags, key])).slice(0, 8);
            return supabase
              .from("transactions")
              .update({ tags: nextTags })
              .eq("id", existing.id)
              .eq("user_id", userId);
          }),
        );
      }

      await onSynced();
      await loadSyncTelemetry();

      const parts = [
        `${summary.inserted.toLocaleString("fa-IR")} تراکنش جدید ثبت شد`,
        summary.linked > 0 ? `${summary.linked.toLocaleString("fa-IR")} مورد به پیامک متصل شد` : "",
        summary.skipped > 0 ? `${summary.skipped.toLocaleString("fa-IR")} تکراری رد شد` : "",
        matchedCount > 0 ? `${matchedCount.toLocaleString("fa-IR")} مورد با نام یادگرفته‌شده تکمیل شد` : "",
        `${summary.balancesUpdated.toLocaleString("fa-IR")} موجودی زنده آپدیت شد`,
      ].filter(Boolean);

      setMessage({
        type: "success",
        text: collected.length || summary.balancesUpdated
          ? `همگام‌سازی انجام شد: ${parts.join(" • ")}.`
          : "در این بازه تراکنش جدیدی پیدا نشد.",
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "همگام‌سازی انجام نشد." });
    } finally {
      setProgressText(null);
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setMessage(null);
    try {
      await callApi({ action: "logout" });
      setDeposits([]);
      setSelectedDeposit("__all__");
      setPreviewRows([]);
      await loadStatus();
      setMessage({ type: "success", text: "اتصال موبایلت قطع و نشست پاک شد." });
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

  const syncCommand = `darayiban-bridge sync --month ${selectedYear}/${String(selectedMonth).padStart(2, "0")}`;
  const selectedMonthName = jalaliMonths.find((m) => m.value === selectedMonth)?.label ?? "آذر";

  return (
    <article className="panel lesson-card" style={{ marginTop: "1rem" }}>
      <span><Landmark size={18} /></span>
      <div style={{ width: "100%" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <h2 style={{ margin: 0 }}>اتصال به همراه بانک سامان — موبایلت (فقط‌خواندنی)</h2>
          <span
            className="pill"
            style={{
              background: status?.loggedIn
                ? "rgba(16,185,129,0.16)"
                : status?.state === "otp_required"
                  ? "rgba(245,158,11,0.18)"
                  : "rgba(148,163,184,0.18)",
              color: status?.loggedIn ? "#10b981" : status?.state === "otp_required" ? "#f59e0b" : "inherit",
            }}
          >
            {status?.loggedIn ? "متصل" : status?.state === "otp_required" ? "در انتظار کد پیامکی" : "فقط‌خواندنی و امن"}
          </span>
        </div>
        <p style={{ marginTop: "0.45rem" }}>
          رمز عبورت ذخیره نمی‌شود، هیچ ابزار انتقال وجهی وجود ندارد و فقط موجودی زنده و گردش حساب با تایید پیامکی (OTP) خودت خوانده می‌شود.
        </p>

        {userId && (liveBalances.length > 0 || lastSyncEvent) && (
          <div style={{ display: "grid", gap: "0.65rem", margin: "0.85rem 0", padding: "0.85rem", borderRadius: "12px", background: "rgba(148,163,184,0.1)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", fontSize: "0.88rem" }}>
              <strong>موجودی ثبت‌شده و آخرین همگام‌سازی سامان</strong>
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
                  <div key={bal.id} style={{ padding: "0.55rem 0.85rem", borderRadius: "10px", background: "rgba(16,185,129,0.14)", fontSize: "0.88rem" }}>
                    <strong>{money(tomanValue(bal.balance, bal.currency))} تومان</strong>
                    <span style={{ marginRight: "0.5rem", opacity: 0.85 }}>
                      {bal.account_hint ? `حساب/کارت ${bal.account_hint}` : "بانک سامان"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {message && (
          <div
            role="status"
            style={{
              margin: "0.75rem 0",
              padding: "0.7rem 0.9rem",
              borderRadius: "10px",
              fontSize: "0.9rem",
              background: message.type === "success" ? "rgba(16,185,129,0.14)" : "rgba(239,68,68,0.14)",
              color: message.type === "success" ? "#10b981" : "#f87171",
            }}
          >
            {message.text}
          </div>
        )}

        {!userId && (
          <div style={{ margin: "0.75rem 0", padding: "0.75rem 0.9rem", borderRadius: "10px", background: "rgba(245,158,11,0.12)", fontSize: "0.88rem" }}>
            برای اتصال امن به موبایلت، ابتدا با حساب کاربری دارایی‌بان (گوگل یا ایمیل) وارد شو.
          </div>
        )}

        {userId && webEnabled && (
          status?.state === "otp_required" ? (
            <form className="data-form" onSubmit={(event) => void handleOtp(event)} style={{ maxWidth: "400px", marginTop: "0.85rem" }}>
              <label style={{ display: "grid", gap: "0.35rem", fontSize: "0.85rem" }}>
                <span>کد تایید پیامک‌شده از بانک سامان (OTP)</span>
                <input
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="مثلاً 123456"
                  value={otpCode}
                  onChange={(event) => setOtpCode(event.target.value)}
                  required
                />
              </label>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button className="primary-button small" disabled={busy} type="submit">
                  <ShieldCheck size={16} />
                  {busy ? "در حال بررسی..." : "تایید کد و اتصال"}
                </button>
                <button className="secondary-button small" disabled={busy} onClick={() => void handleResendOtp()} type="button">
                  ارسال مجدد کد
                </button>
                <button className="secondary-button small" disabled={busy} onClick={() => void handleLogout()} type="button">
                  انصراف
                </button>
              </div>
            </form>
          ) : status?.loggedIn ? (
            <div className="data-form" style={{ maxWidth: "560px", marginTop: "0.85rem" }}>
              {deposits.length > 0 && (
                <label style={{ display: "grid", gap: "0.35rem", fontSize: "0.85rem" }}>
                  <span>حساب بانکی سامان</span>
                  <select value={selectedDeposit} onChange={(event) => setSelectedDeposit(event.target.value)}>
                    {deposits.length > 1 && (
                      <option value="__all__">
                        همه حساب‌های سامان ({deposits.length.toLocaleString("fa-IR")} حساب — مجموع {money(Math.round(totalLiveDepositBalanceIrr / 10))} تومان)
                      </option>
                    )}
                    {deposits.map((item) => (
                      <option key={item.number} value={item.number}>
                        {item.title || item.label || "سپرده سامان"} — {item.number}
                        {typeof item.balance === "number" ? ` (${money(Math.round(item.balance / 10))} تومان)` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {(activeDepositBalanceIrr !== null || (selectedDeposit === "__all__" && deposits.length > 0)) && (
                <div style={{ padding: "0.65rem 0.9rem", borderRadius: "10px", background: "rgba(16,185,129,0.14)", fontSize: "0.92rem" }}>
                  موجودی زنده از موبایلت:{" "}
                  <strong>
                    {money(Math.round((activeDepositBalanceIrr ?? totalLiveDepositBalanceIrr) / 10))} تومان
                  </strong>
                </div>
              )}

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <select value={rangeMode} onChange={(event) => setRangeMode(event.target.value as "days30" | "month")}>
                  <option value="month">استخراج کامل یک ماه شمسی</option>
                  <option value="days30">۳۰ روز اخیر</option>
                </select>
                {rangeMode === "month" && (
                  <>
                    <select value={selectedMonth} onChange={(event) => setSelectedMonth(Number(event.target.value))}>
                      {jalaliMonths.map((m) => (
                        <option key={m.value} value={m.value}>ماه {m.label}</option>
                      ))}
                    </select>
                    <select value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>
                      {jalaliYears.map((y) => (
                        <option key={y} value={y}>سال {y.toLocaleString("fa-IR")}</option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button className="primary-button small" disabled={busy} onClick={() => void handleSync()} type="button">
                  <RefreshCw size={16} className={busy ? "spin" : ""} />
                  {busy
                    ? (progressText ?? "در حال دریافت و ثبت...")
                    : rangeMode === "month"
                      ? `همگام‌سازی کامل ${selectedMonthName} ${selectedYear.toLocaleString("fa-IR")} + موجودی زنده`
                      : "همگام‌سازی ۳۰ روز اخیر + موجودی زنده"}
                </button>
                <button className="secondary-button small" disabled={busy} onClick={() => void handleLogout()} type="button">
                  <LogOut size={16} />
                  قطع اتصال
                </button>
              </div>
            </div>
          ) : (
            <form className="data-form" onSubmit={(event) => void handleLogin(event)} style={{ maxWidth: "400px", marginTop: "0.85rem" }}>
              <label style={{ display: "grid", gap: "0.35rem", fontSize: "0.85rem" }}>
                <span>نام کاربری موبایلت سامان</span>
                <input
                  dir="ltr"
                  autoComplete="username"
                  placeholder="نام کاربری همراه بانک"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  required
                />
              </label>
              <label style={{ display: "grid", gap: "0.35rem", fontSize: "0.85rem" }}>
                <span>رمز عبور موبایلت</span>
                <input
                  dir="ltr"
                  type="password"
                  autoComplete="current-password"
                  placeholder="رمز عبور (ذخیره نمی‌شود)"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
              <button className="primary-button small" disabled={busy} type="submit">
                <ShieldCheck size={16} />
                {busy ? "در حال اتصال امن..." : "ورود فقط‌خواندنی به موبایلت سامان"}
              </button>
            </form>
          )
        )}

        {previewRows.length > 0 && (
          <div style={{ display: "grid", gap: "0.5rem", marginTop: "1rem" }}>
            <div style={{ fontSize: "0.85rem", opacity: 0.85 }}>
              نمایش {Math.min(previewRows.length, 50).toLocaleString("fa-IR")} از {previewRows.length.toLocaleString("fa-IR")} تراکنش دریافت‌شده (همگی در بخش «تراکنش‌ها» ثبت شدند):
            </div>
            {previewRows.slice(0, 50).map((row) => (
              <div
                key={row.external_ref}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "0.75rem",
                  padding: "0.65rem 0.85rem",
                  borderRadius: "10px",
                  background: "rgba(148,163,184,0.12)",
                  fontSize: "0.85rem",
                }}
              >
                <div style={{ display: "grid", gap: "0.2rem" }}>
                  <strong>{row.description || "بدون توضیح"}</strong>
                  <span style={{ opacity: 0.78, fontSize: "0.78rem" }}>
                    {[row.category, row.from_card || row.to_card, dateTime(row.transaction_time)].filter(Boolean).join(" • ")}
                  </span>
                </div>
                <strong style={{ color: row.type === "deposit" ? "#10b981" : "#f87171", whiteSpace: "nowrap" }}>
                  {row.type === "deposit" ? "+" : "−"}{Math.round(row.amount / 10).toLocaleString("fa-IR")} تومان
                </strong>
              </div>
            ))}
          </div>
        )}

        {userId && (
          <details style={{ marginTop: "1.1rem", opacity: 0.85, fontSize: "0.83rem" }}>
            <summary style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
              <Terminal size={14} />
              تنظیمات پیشرفته همگام‌سازی خودکار پس‌زمینه (پل CLI / سرور)
            </summary>
            <div style={{ display: "grid", gap: "0.5rem", marginTop: "0.65rem" }}>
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
          </details>
        )}
      </div>
    </article>
  );
}
