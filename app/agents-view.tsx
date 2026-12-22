"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { ViewHeader } from "./view-header";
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
];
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
}: {
  value: string;
  secret?: boolean;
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
  return (
    <>
      <div className={secret ? "secret-box" : "endpoint-box"}>
        <code dir="ltr">{value}</code>
        <button type="button" aria-label="کپی" onClick={copy}>
          {state === "کپی شد" ? <Check size={17} /> : <Copy size={17} />}
        </button>
      </div>
      <small role="status">{state}</small>
    </>
  );
}

export function AgentsView({ userId }: { userId: string }) {
  const [tokens, setTokens] = useState<AutomationToken[]>([]);
  const [logs, setLogs] = useState<Activity[]>([]);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
      return;
    }
    setTokens(list.data);
    setLogs(activity.data);
    setError("");
  }, [userId]);
  useEffect(() => {
    const initial = window.setTimeout(refresh, 0);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);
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
  return (
    <section className="data-view academy-view agents-view">
      <ViewHeader
        kicker="دسترسی فقط‌خواندنی"
        title="اتصال ایجنت‌ها"
        text="برای هر ایجنت یک توکن جدا بسازید تا بتوانید دسترسی آن را مستقل لغو کنید."
      />
      {error && <p role="alert">{error}</p>}
      <div className="academy-grid">
        <article className="panel lesson-card">
          <span>۱</span>
          <div>
            <h2>چه چیزی در دسترس ایجنت است؟</h2>
            <p>
              تراکنش‌ها، خلاصه هزینه‌ها، موجودی بانک‌ها، بودجه‌ها، بدهی‌ها و
              طلب‌ها و دارایی‌ها. ایجنت نمی‌تواند چیزی تغییر دهد یا پول جابه‌جا
              کند.
            </p>
            <p>
              <strong>
                اطلاعاتی که ایجنت می‌خواند به ارائه‌دهندهٔ هوش مصنوعی آن ارسال
                می‌شود.
              </strong>{" "}
              توکن را فقط در تنظیمات امن کلاینت وارد کنید و در چت نفرستید.
            </p>
            <h2>نشانی سرور</h2>
            <CopyBox value={url} />
          </div>
        </article>
        <article className="panel lesson-card">
          <span>۲</span>
          <div>
            <h2>ساخت توکن</h2>
            {secret ? (
              <>
                <p>
                  توکن فقط همین بار نمایش داده می‌شود. پیش از بستن آن را کپی
                  کنید.
                </p>
                <CopyBox value={secret} secret />
                <button
                  className="secondary-button"
                  onClick={() => setSecret("")}
                >
                  ذخیره کردم، پنهان کن
                </button>
              </>
            ) : (
              <form onSubmit={create}>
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
                  <select name="days">
                    {[30, 90, 365].map((n) => (
                      <option key={n} value={n}>
                        {n.toLocaleString("fa-IR")} روز
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  disabled={busy}
                  className="primary-button"
                  type="submit"
                >
                  <Plus size={18} />
                  ساخت توکن
                </button>
              </form>
            )}
          </div>
        </article>
        <article className="panel lesson-card">
          <span>۳</span>
          <div>
            <h2>اتصال‌های من</h2>
            {!tokens.length && <p>هنوز اتصالی ثبت نشده است.</p>}
            {tokens.map((t) => (
              <div className="agent-row" key={t.id}>
                <strong>{t.label}</strong>
                <p>آخرین استفاده‌ · {date(t.last_used_at)}</p>
                <p>انقضا · {date(t.expires_at)}</p>
                {t.revoked_at ? (
                  "لغو شده"
                ) : t.expires_at &&
                  Date.parse(t.expires_at) <= new Date().getTime() ? (
                  "منقضی شده"
                ) : (
                  <button
                    disabled={busy}
                    className="secondary-danger-button"
                    onClick={() => revoke(t.id)}
                  >
                    لغو دسترسی
                  </button>
                )}
              </div>
            ))}
          </div>
        </article>
        <article className="panel lesson-card">
          <span>۴</span>
          <div>
            <h2>فعالیت‌های اخیر</h2>
            {!logs.length && <p>هنوز گزارشی از خواندن داده‌ها ثبت نشده است.</p>}
            {logs.map((l, i) => (
              <div className="agent-row" key={i}>
                <strong>
                  {tokens.find((t) => t.id === l.token_id)?.label ??
                    "اتصال پیشین"}{" "}
                  · {titles[l.tool_name]}
                </strong>
                <p>
                  {date(l.called_at)} · {l.result_count.toLocaleString("fa-IR")}{" "}
                  نتیجه
                </p>
              </div>
            ))}
            <button className="secondary-button" onClick={refresh}>
              به‌روزرسانی
            </button>
          </div>
        </article>
        {setups.map(([name, path, value], i) => (
          <article className="panel lesson-card" key={name}>
            <span>{(i + 5).toLocaleString("fa-IR")}</span>
            <div>
              <h2>{name}</h2>
              {path && <p dir="ltr">{path}</p>}
              <p>
                {i === 1
                  ? "توکن را در متغیر محیطی DARAYIBAN_MCP_TOKEN قرار دهید و کدکس را دوباره باز کنید."
                  : "به جای <TOKEN> توکن همین اتصال را وارد کنید."}
              </p>
              <CopyBox value={value} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
