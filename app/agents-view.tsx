"use client";

import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  Activity as ActivityIcon,
  Check,
  Clock,
  Copy,
  Ellipsis,
  Eye,
  KeyRound,
  Layers,
  LoaderCircle,
  Plug,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import type { AutomationToken } from "./finance-types";

const url = "https://selfmali.vercel.app/mcp";
const setups = [
  [
    "Claude Code",
    "",
    "claude mcp add --transport http darayiban " +
      url +
      ' --header "Authorization: Bearer <TOKEN>"',
  ],
  [
    "Codex",
    "~/.codex/config.toml",
    '[mcp_servers.darayiban]\nurl = "' +
      url +
      '"\nbearer_token_env_var = "DARAYIBAN_MCP_TOKEN"',
  ],
  [
    "Antigravity",
    "~/.gemini/config/mcp_config.json",
    JSON.stringify(
      {
        mcpServers: {
          darayiban: {
            serverUrl: url,
            headers: { Authorization: "Bearer <TOKEN>" },
          },
        },
      },
      null,
      2,
    ),
  ],
  [
    "سایر کلاینت‌ها",
    "",
    "URL: " +
      url +
      "\nTransport: Streamable HTTP\nAuthorization: Bearer <TOKEN>",
  ],
] as const;

const titles: Record<string, string> = {
  list_transactions: "تراکنش‌ها",
  get_spending_summary: "خلاصه هزینه‌ها",
  get_balances: "موجودی بانک‌ها",
  list_budgets: "بودجه‌ها",
  list_assets: "دارایی‌ها",
  list_obligations: "بدهی‌ها و طلب‌ها",
};

type Activity = {
  token_id: string;
  tool_name: string;
  called_at: string;
  result_count: number;
};

const date = (s: string | null) =>
  s
    ? new Date(s).toLocaleString("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "هنوز استفاده نشده";

function CopyBox({
  value,
  secret = false,
  multiline = false,
  label = "کپی",
}: {
  value: string;
  secret?: boolean;
  multiline?: boolean;
  label?: string;
}) {
  const [state, setState] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("کپی شد");
    } catch {
      setState("برای کپی، متن را انتخاب کنید");
    }
    window.setTimeout(() => setState(""), 2500);
  }
  const boxClass = multiline
    ? "agents-command-box"
    : secret
      ? "secret-box"
      : "endpoint-box";
  return (
    <div className="agents-copy-wrap">
      <div className={boxClass} dir="ltr">
        {multiline ? <pre dir="ltr">{value}</pre> : <code dir="ltr">{value}</code>}
        <button type="button" aria-label={label} title={label} onClick={copy}>
          {state === "کپی شد" ? <Check size={17} /> : <Copy size={17} />}
        </button>
      </div>
      {state && (
        <small className="agents-copy-status" role="status">
          {state}
        </small>
      )}
    </div>
  );
}

function ClientIcon({ index }: { index: number }) {
  if (index === 0) return <span className="agents-mark-sun" aria-hidden="true">✳</span>;
  if (index === 1) return <Terminal size={16} aria-hidden="true" />;
  if (index === 2) return <span className="agents-mark-ag" aria-hidden="true" />;
  return <Ellipsis size={16} aria-hidden="true" />;
}

export function AgentsView({ userId }: { userId: string }) {
  const [tokens, setTokens] = useState<AutomationToken[]>([]);
  const [logs, setLogs] = useState<Activity[]>([]);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState(0);
  const [now, setNow] = useState(0);

  const refresh = useCallback(async () => {
    const [list, activity] = await Promise.all([
      supabase
        .from("automation_tokens")
        .select("id,label,scopes,last_used_at,created_at,revoked_at,expires_at")
        .eq("user_id", userId)
        .eq("scopes", "{mcp_read}")
        .order("created_at", { ascending: false }),
      supabase
        .from("mcp_audit_log")
        .select("token_id,tool_name,called_at,result_count")
        .eq("user_id", userId)
        .order("called_at", { ascending: false })
        .limit(12),
    ]);
    if (list.error || activity.error) {
      setError("دریافت اطلاعات اتصال‌ها ناموفق بود.");
      setLoading(false);
      return;
    }
    setTokens(list.data);
    setLogs(activity.data);
    setNow(Date.now());
    setError("");
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    const initial = window.setTimeout(refresh, 0);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  async function handleManualRefresh() {
    setLoading(true);
    await refresh();
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const label = String(data.get("label")).trim();
    const days = Number(data.get("days"));
    if (!label || ![30, 90, 365].includes(days)) {
      setError("نام و مدت اعتبار را مشخص کنید.");
      return;
    }
    setBusy(true);
    try {
      const hex = (bytes: Uint8Array) =>
        Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      const raw = "mcp_" + hex(crypto.getRandomValues(new Uint8Array(32)));
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(raw),
      );
      const { error } = await supabase.from("automation_tokens").insert({
        user_id: userId,
        label,
        token_hash: hex(new Uint8Array(digest)),
        scopes: ["mcp_read"],
        expires_at: new Date(Date.now() + days * 86400000).toISOString(),
      });
      if (error) throw error;
      setSecret(raw);
      form.reset();
      await refresh();
    } catch {
      setError("توکن ساخته نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (!window.confirm("دسترسی این ایجنت لغو شود؟")) return;
    setBusy(true);
    const { error } = await supabase
      .from("automation_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", id)
      .eq("scopes", "{mcp_read}");
    if (error) setError("لغو دسترسی ناموفق بود.");
    else {
      setSecret("");
      await refresh();
    }
    setBusy(false);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = setups.length;
    let next: number | null = null;
    if (event.key === "ArrowLeft") next = (index + 1) % count;
    else if (event.key === "ArrowRight") next = (index + count - 1) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next === null) return;
    event.preventDefault();
    setActiveTab(next);
    document.getElementById(`agent-tab-${next}`)?.focus();
  }

  const [activeName, activePath, activeCode] = setups[activeTab];
  const isExpired = (t: AutomationToken) =>
    Boolean(t.expires_at) && now > 0 && Date.parse(t.expires_at!) <= now;
  const activeCount = tokens.filter((t) => !t.revoked_at && !isExpired(t)).length;

  return (
    <section className="data-view agents-view">
      <header className="panel agents-hero">
        <div className="agents-hero-copy">
          <span className="agents-badge">
            <Eye size={16} aria-hidden="true" />
            دسترسی فقط‌خواندنی
          </span>
          <h1>اتصال ایجنت‌ها</h1>
          <p className="agents-lead">
            برای هر ایجنت یک توکن جدا بسازید تا بتوانید دسترسی آن را مستقل لغو کنید.
          </p>
          <div className="agents-scope-note">
            <h2>چه چیزی در دسترس ایجنت است؟</h2>
            <p>
              تراکنش‌ها، خلاصه هزینه‌ها، موجودی بانک‌ها، بودجه‌ها، بدهی‌ها و
              طلب‌ها و دارایی‌ها. ایجنت نمی‌تواند چیزی تغییر دهد یا پول جابه‌جا
              کند.
            </p>
          </div>
        </div>
        <div className="agents-hero-art" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/agents-vault.webp"
            alt=""
            width={960}
            height={419}
          />
        </div>
      </header>

      <div className="agents-notice" role="note">
        <ShieldCheck size={19} aria-hidden="true" />
        <p>
          اطلاعاتی که ایجنت می‌خواند به ارائه‌دهندهٔ هوش مصنوعی آن ارسال می‌شود.
          توکن را فقط در تنظیمات امن کلاینت وارد کنید و در چت نفرستید.
        </p>
      </div>

      {error && (
        <p className="agents-error" role="alert">
          {error}
        </p>
      )}

      <div className="agents-workspace">
        <article className="panel agents-steps-card">
          <section className="agents-step">
            <div className="agents-step-head">
              <span className="agents-step-num">۱</span>
              <KeyRound size={18} aria-hidden="true" />
              <h2>ساخت توکن</h2>
            </div>
            {secret ? (
              <div className="agents-issued">
                <p>
                  توکن فقط همین بار نمایش داده می‌شود. پیش از بستن آن را کپی
                  کنید.
                </p>
                <div className="agents-issued-row">
                  <CopyBox value={secret} secret label="کپی توکن" />
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setSecret("")}
                  >
                    ذخیره کردم، پنهان کن
                  </button>
                </div>
              </div>
            ) : (
              <form className="agents-create-form" onSubmit={create}>
                <label>
                  نام اتصال
                  <input
                    name="label"
                    required
                    maxLength={60}
                    placeholder="مثلاً کدکس لپ‌تاپ"
                  />
                </label>
                <label>
                  مدت اعتبار
                  <select name="days" defaultValue={30}>
                    {[30, 90, 365].map((n) => (
                      <option key={n} value={n}>
                        {n.toLocaleString("fa-IR")} روز
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  disabled={busy}
                  className="primary-button agents-submit-btn"
                  type="submit"
                >
                  <Plus size={18} aria-hidden="true" />
                  ساخت توکن
                </button>
              </form>
            )}
          </section>

          <section className="agents-step">
            <div className="agents-step-head">
              <span className="agents-step-num">۲</span>
              <Layers size={18} aria-hidden="true" />
              <h2>انتخاب کلاینت</h2>
            </div>
            <div
              className="agents-tabs"
              role="tablist"
              aria-label="انتخاب کلاینت"
            >
              {setups.map(([name], index) => {
                const selected = activeTab === index;
                return (
                  <button
                    key={name}
                    id={`agent-tab-${index}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="agent-setup-panel"
                    tabIndex={selected ? 0 : -1}
                    className={`agents-tab${selected ? " active" : ""}${index < 3 ? " ltr-label" : ""}`}
                    onClick={() => setActiveTab(index)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                  >
                    <ClientIcon index={index} />
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="agents-step">
            <div className="agents-step-head">
              <span className="agents-step-num">۳</span>
              <Server size={18} aria-hidden="true" />
              <h2>اتصال</h2>
            </div>
            <div className="agents-server-row">
              <strong>نشانی سرور</strong>
              <CopyBox value={url} label="کپی نشانی سرور" />
            </div>
            <div
              id="agent-setup-panel"
              role="tabpanel"
              aria-labelledby={`agent-tab-${activeTab}`}
              className="agents-setup-panel"
            >
              {activePath && (
                <div className="agents-path-row">
                  <CopyBox value={activePath} label={`کپی مسیر ${activeName}`} />
                </div>
              )}
              <p className="agents-help">
                {activeTab === 1
                  ? "توکن را در متغیر محیطی DARAYIBAN_MCP_TOKEN قرار دهید و کدکس را دوباره باز کنید."
                  : "به جای <TOKEN> توکن همین اتصال را وارد کنید."}
              </p>
              <CopyBox value={activeCode} multiline label="کپی دستور" />
            </div>
          </section>
        </article>

        <aside className="agents-sidebar">
          <section className="panel agents-side-card">
            <div className="agents-side-head">
              <div className="agents-side-title">
                <Plug size={18} aria-hidden="true" />
                <h2>اتصال‌های من</h2>
              </div>
              <span className="agents-count-pill">
                {(activeCount || tokens.length).toLocaleString("fa-IR")}
              </span>
            </div>

            {!tokens.length ? (
              <div className="agents-empty">
                <Plug size={36} aria-hidden="true" />
                <p>هنوز اتصالی ثبت نشده است.</p>
              </div>
            ) : (
              <div className="agents-list">
                {tokens.map((t) => {
                  const expired = isExpired(t);
                  const active = !t.revoked_at && !expired;
                  return (
                    <div className="agents-connection-item" key={t.id}>
                      <div className="agents-connection-top">
                        <strong className="agents-connection-label">
                          {t.label}
                        </strong>
                        <span
                          className={`agents-status-dot${active ? " is-active" : ""}`}
                          title={
                            t.revoked_at
                              ? "لغو شده"
                              : expired
                                ? "منقضی شده"
                                : "فعال"
                          }
                        />
                      </div>
                      <p>آخرین استفاده · {date(t.last_used_at)}</p>
                      <p>انقضا · {date(t.expires_at)}</p>
                      <div className="agents-connection-actions">
                        {t.revoked_at ? (
                          <span className="agents-state-pill">لغو شده</span>
                        ) : expired ? (
                          <span className="agents-state-pill">منقضی شده</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            className="secondary-danger-button"
                            onClick={() => revoke(t.id)}
                          >
                            لغو دسترسی
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel agents-side-card agents-activity-card">
            <div className="agents-side-head">
              <div className="agents-side-title">
                <ActivityIcon size={18} aria-hidden="true" />
                <h2>فعالیت‌های اخیر</h2>
              </div>
              <button
                type="button"
                className="secondary-button agents-refresh-btn"
                disabled={loading}
                onClick={handleManualRefresh}
              >
                <RefreshCw
                  size={15}
                  className={loading ? "agents-spin" : undefined}
                  aria-hidden="true"
                />
                به‌روزرسانی
              </button>
            </div>

            {loading && !logs.length ? (
              <div className="agents-empty" aria-busy="true">
                <LoaderCircle
                  size={34}
                  className="agents-spin"
                  aria-hidden="true"
                />
                <p>در حال دریافت فعالیت‌ها...</p>
              </div>
            ) : !logs.length ? (
              <div className="agents-empty">
                <Clock size={42} aria-hidden="true" />
                <p>هنوز گزارشی از خواندن داده‌ها ثبت نشده است.</p>
              </div>
            ) : (
              <div className="agents-list" aria-busy={loading}>
                {logs.map((l, i) => (
                  <div className="agents-activity-item" key={`${l.token_id}-${l.called_at}-${i}`}>
                    <strong>
                      {tokens.find((t) => t.id === l.token_id)?.label ??
                        "اتصال پیشین"}{" "}
                      · {titles[l.tool_name] ?? l.tool_name}
                    </strong>
                    <p>
                      {date(l.called_at)} ·{" "}
                      {l.result_count.toLocaleString("fa-IR")} نتیجه
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </section>
  );
}
