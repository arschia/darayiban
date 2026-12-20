import { normalizeDigits, detectBank, parseMessage } from "./parser.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.112.3";
import { notifyOnce } from "../_shared/push.ts";
import { sha256Hex, verifyAutomationToken } from "../_shared/tokens.ts";
import {
  MATCH_WINDOW_MS,
  findMatchingBankImportForSms,
  type ExistingTransactionCandidate,
} from "../_shared/reconciliation.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-selfmali-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}

function localDateInTehran(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tehran",
  }).formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function toman(value: number) {
  return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }).format(value / 10);
}

async function maybeNotifyDailyLimit(
  userId: string,
  transactionTime: string,
) {
  const { data: preference, error: preferenceError } = await db
    .from("notification_preferences")
    .select("daily_limit,daily_limit_enabled")
    .eq("user_id", userId)
    .maybeSingle();
  if (preferenceError || !preference?.daily_limit_enabled || !preference.daily_limit) return;

  const localDate = localDateInTehran(transactionTime);
  const start = new Date(`${localDate}T00:00:00+03:30`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  const { data: expenses, error: expenseError } = await db
    .from("transactions")
    .select("amount")
    .eq("user_id", userId)
    .eq("type", "withdrawal")
    .is("deleted_at", null)
    .gte("transaction_time", start.toISOString())
    .lt("transaction_time", end.toISOString());
  if (expenseError) throw expenseError;

  const total = (expenses ?? []).reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
  const limit = Number(preference.daily_limit);
  if (total < limit) return;

  await notifyOnce(db, {
    userId,
    kind: "daily_limit",
    dedupeKey: `daily-limit:${localDate}`,
    title: "هشدار سقف هزینه روزانه",
    body: `هزینه امروز به ${toman(total)} تومان رسید و از سقف ${toman(limit)} تومان عبور کرد.`,
    tag: `daily-limit-${localDate}`,
    url: "/",
  });
}

async function maybeNotifyTransactionNote(
  userId: string,
  transactionId: string,
  parsed: { type: "deposit" | "withdrawal"; amount: number; bankName: string; transactionTime: string },
) {
  const txMs = Date.parse(parsed.transactionTime);
  if (!Number.isFinite(txMs) || Date.now() - txMs > 24 * 60 * 60 * 1000) return;

  const { data: preference, error: preferenceError } = await db
    .from("notification_preferences")
    .select("transaction_prompt_enabled")
    .eq("user_id", userId)
    .maybeSingle();
  if (preferenceError) return;
  if (preference && preference.transaction_prompt_enabled === false) return;

  const actionLabel = parsed.type === "deposit" ? "واریز" : "برداشت";
  const bankLabel = parsed.bankName ? ` (${parsed.bankName})` : "";
  await notifyOnce(db, {
    userId,
    kind: "transaction_note",
    dedupeKey: `tx-note:${transactionId}`,
    title: `${actionLabel} ${toman(parsed.amount)} تومان${bankLabel}`,
    body: "این تراکنش بابت چی بود؟ لمس کن تا سریع ثبت بشه.",
    tag: `tx-note-${transactionId}`,
    url: `/?tx=${transactionId}`,
  });
}

export async function handler(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  try {
    const tokenCheck = await verifyAutomationToken(
      db,
      request.headers.get("x-selfmali-token"),
      "sms",
    );
    if (!tokenCheck.ok) {
      return json({ ok: false, error: tokenCheck.error }, tokenCheck.status);
    }
    const tokenRow = tokenCheck.token;

    const body = await request.json().catch(() => ({}));
    // Validate the phone's saved connection without inventing a transaction.
    if (body?.operation === "status") return json({ ok: true, user_id: tokenRow.user_id });
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const deviceTime = typeof body?.device_time === "string" ? body.device_time : undefined;
    const providedBank = typeof body?.bank_name === "string" ? body.bank_name : undefined;
    const userNote = typeof body?.note === "string"
      ? body.note.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 140)
      : "";
    if (!message) return json({ ok: false, error: "missing_message" }, 400);

    const normalized = normalizeDigits(message);
    const fingerprint = await sha256Hex(`${tokenRow.user_id}:${normalized}`);
    const parsed = parseMessage(message, deviceTime, providedBank);

    await db
      .from("automation_tokens")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", tokenRow.id);

    if (parsed.ignored) {
      await db.from("ingest_events").insert({
        user_id: tokenRow.user_id,
        source: "iphone_shortcut",
        status: "ignored",
        bank_name: detectBank(normalized, providedBank),
        error_message: parsed.reason,
      });
      return json({ ok: true, ignored: true, reason: parsed.reason });
    }

    if (Deno.env.get("ENABLE_BANK_IMPORT_SMS_DEDUPE") === "1") {
      const txMs = Date.parse(parsed.transactionTime);
      const minIso = new Date(txMs - MATCH_WINDOW_MS).toISOString();
      const maxIso = new Date(txMs + MATCH_WINDOW_MS).toISOString();
      const { data: candidates } = await db
        .from("transactions")
        .select("id,type,amount,bank_name,transaction_time,external_ref,deleted_at")
        .eq("user_id", tokenRow.user_id)
        .is("deleted_at", null)
        .like("external_ref", "mobillet:%")
        .gte("transaction_time", minIso)
        .lte("transaction_time", maxIso);

      const dedupe = findMatchingBankImportForSms(
        {
          type: parsed.type,
          amount: parsed.amount,
          bank_name: parsed.bankName,
          transaction_time: parsed.transactionTime,
        },
        (candidates ?? []) as ExistingTransactionCandidate[],
      );
      if (dedupe.matchId) {
        await db.from("ingest_events").insert({
          user_id: tokenRow.user_id,
          source: "iphone_shortcut",
          status: "ignored",
          bank_name: parsed.bankName,
          transaction_id: dedupe.matchId,
          error_message: "duplicate_bank_import",
        });
        if (parsed.balance !== null) {
          await db.rpc("record_bank_balance", {
            p_user_id: tokenRow.user_id,
            p_bank_name: parsed.bankName,
            p_account_hint: parsed.fromCard ?? parsed.toCard ?? "",
            p_balance: parsed.balance,
            p_currency: "IRR",
            p_reported_at: parsed.transactionTime,
            p_transaction_id: dedupe.matchId,
          });
        }
        return json({
          ok: true,
          ignored: true,
          reason: "duplicate_bank_import",
          transaction_id: dedupe.matchId,
        });
      }
    }

    const transaction = {
      user_id: tokenRow.user_id,
      type: parsed.type,
      amount: parsed.amount,
      currency: parsed.currency,
      description: userNote || parsed.description,
      from_card: parsed.fromCard,
      to_card: parsed.toCard,
      transaction_time: parsed.transactionTime,
      category: parsed.category,
      external_ref: fingerprint,
      bank_name: parsed.bankName,
      source: "iphone_shortcut",
    };

    const { data: inserted, error: insertError } = await db
      .from("transactions")
      .insert(transaction)
      .select("id")
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        await db.from("ingest_events").insert({
          user_id: tokenRow.user_id,
          source: "iphone_shortcut",
          status: "ignored",
          bank_name: parsed.bankName,
          error_message: "duplicate_message",
        });
        return json({ ok: true, ignored: true, reason: "duplicate_message" });
      }
      await db.from("ingest_events").insert({
        user_id: tokenRow.user_id,
        source: "iphone_shortcut",
        status: "failed",
        bank_name: parsed.bankName,
        error_message: insertError.message,
      });
      return json({ ok: false, error: "insert_failed" }, 500);
    }

    await db.from("ingest_events").insert({
      user_id: tokenRow.user_id,
      source: "iphone_shortcut",
      status: "parsed",
      bank_name: parsed.bankName,
      transaction_id: inserted.id,
    });

    if (parsed.balance !== null) {
      const { error: balanceError } = await db.rpc("record_bank_balance", {
        p_user_id: tokenRow.user_id,
        p_bank_name: parsed.bankName,
        p_account_hint: parsed.fromCard ?? parsed.toCard ?? "",
        p_balance: parsed.balance,
        p_currency: "IRR",
        p_reported_at: parsed.transactionTime,
        p_transaction_id: inserted.id,
      });
      if (balanceError) console.error("bank_balance_update_failed", balanceError.message);
    }

    if (parsed.type === "withdrawal") {
      EdgeRuntime.waitUntil(
        maybeNotifyDailyLimit(tokenRow.user_id, parsed.transactionTime).catch((error) =>
          console.error("daily_limit_notification_failed", error),
        ),
      );
    }

    if (!userNote) {
      EdgeRuntime.waitUntil(
        maybeNotifyTransactionNote(tokenRow.user_id, inserted.id, parsed).catch((error) =>
          console.error("transaction_note_notification_failed", error),
        ),
      );
    }

    return json({
      ok: true,
      transaction_id: inserted.id,
      parsed,
    });
  } catch (error) {
    return json(
      { ok: false, error: error instanceof Error ? error.message : "unknown_error" },
      500,
    );
  }
}

Deno.serve(handler);
