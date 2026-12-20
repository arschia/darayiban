import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.112.3";
import { verifyAutomationToken } from "../_shared/tokens.ts";
import {
  MATCH_WINDOW_MS,
  planBankReconciliation,
  type ExistingLink,
  type ExistingTransactionCandidate,
  type IncomingBankTransaction,
} from "../_shared/reconciliation.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const MAX_BATCH = 100;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-selfmali-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ValidBalance = {
  bank_name: string;
  deposit_number: string;
  account_hint: string;
  balance_irr: number;
  currency: "IRR";
  reported_at: string;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}

function validateTransaction(raw: unknown): IncomingBankTransaction | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.external_ref !== "string" || !/^mobillet:[A-Za-z0-9_.:-]{1,100}$/.test(r.external_ref)) return null;
  if (r.type !== "deposit" && r.type !== "withdrawal") return null;
  if (typeof r.amount !== "number" || !Number.isInteger(r.amount) || r.amount <= 0) return null;
  if (r.currency !== "IRR" || r.source !== "import") return null;
  if (typeof r.bank_name !== "string" || !r.bank_name.trim() || r.bank_name.length > 60) return null;
  if (typeof r.transaction_time !== "string" || Number.isNaN(Date.parse(r.transaction_time))) return null;

  return {
    external_ref: r.external_ref,
    type: r.type,
    amount: r.amount,
    currency: "IRR",
    bank_name: r.bank_name.trim(),
    transaction_time: new Date(r.transaction_time).toISOString(),
    description: typeof r.description === "string" ? r.description.slice(0, 300) : null,
    from_card: typeof r.from_card === "string" ? r.from_card.slice(0, 40) : null,
    to_card: typeof r.to_card === "string" ? r.to_card.slice(0, 40) : null,
    category: typeof r.category === "string" && r.category.length <= 40 ? r.category : "سایر",
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string").slice(0, 8) : ["موبایلت"],
    source: "import",
  };
}

function validateBalance(raw: unknown): ValidBalance | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.bank_name !== "string" || !r.bank_name.trim() || r.bank_name.length > 60) return null;
  if (typeof r.deposit_number !== "string" || !r.deposit_number.trim() || r.deposit_number.length > 64) return null;
  if (typeof r.account_hint !== "string" || r.account_hint.length > 64) return null;
  if (typeof r.balance_irr !== "number" || !Number.isInteger(r.balance_irr) || r.balance_irr < 0) return null;
  if (r.currency !== "IRR") return null;
  if (typeof r.reported_at !== "string" || Number.isNaN(Date.parse(r.reported_at))) return null;
  return {
    bank_name: r.bank_name.trim(),
    deposit_number: r.deposit_number.trim(),
    account_hint: r.account_hint.trim(),
    balance_irr: r.balance_irr,
    currency: "IRR",
    reported_at: new Date(r.reported_at).toISOString(),
  };
}

export async function handler(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  try {
    const auth = await verifyAutomationToken(db, request.headers.get("x-selfmali-token"), "bank_sync");
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ ok: false, error: "invalid_json" }, 400);

    const dryRun = body.dryRun === true;
    const rawTxs = Array.isArray(body.transactions) ? body.transactions : [];
    const rawBalances = Array.isArray(body.balances) ? body.balances : [];
    if (rawTxs.length > MAX_BATCH || rawBalances.length > 20) {
      return json({ ok: false, error: "batch_too_large" }, 400);
    }

    const txs: IncomingBankTransaction[] = [];
    for (const item of rawTxs) {
      const valid = validateTransaction(item);
      if (!valid) return json({ ok: false, error: "invalid_transaction_payload" }, 400);
      txs.push(valid);
    }

    const balances: ValidBalance[] = [];
    for (const item of rawBalances) {
      const valid = validateBalance(item);
      if (!valid) return json({ ok: false, error: "invalid_balance_payload" }, 400);
      balances.push(valid);
    }

    const userId = auth.token.user_id;
    await db.from("automation_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", auth.token.id);

    const times = txs.map((t) => Date.parse(t.transaction_time));
    const minWindow = times.length ? new Date(Math.min(...times) - MATCH_WINDOW_MS).toISOString() : new Date().toISOString();
    const maxWindow = times.length ? new Date(Math.max(...times) + MATCH_WINDOW_MS).toISOString() : new Date().toISOString();

    const [{ data: existingLinks }, { data: existingPool }] = txs.length
      ? await Promise.all([
          db.from("bank_import_links").select("bank_ref,transaction_id").eq("user_id", userId),
          db
            .from("transactions")
            .select("id,type,amount,bank_name,transaction_time,external_ref,deleted_at")
            .eq("user_id", userId)
            .gte("transaction_time", minWindow)
            .lte("transaction_time", maxWindow),
        ])
      : [{ data: [] }, { data: [] }];

    const plan = planBankReconciliation(
      txs,
      (existingPool ?? []) as ExistingTransactionCandidate[],
      (existingLinks ?? []) as ExistingLink[],
    );

    let { inserted, skipped } = plan.counts;
    const { linked, ambiguous } = plan.counts;
    let balancesUpdated = 0;

    if (!dryRun) {
      for (const decision of plan.decisions) {
        if (decision.action === "ambiguous") {
          await db.from("ingest_events").insert({
            user_id: userId,
            source: "bank_sync",
            status: "ambiguous",
            bank_name: decision.row.bank_name,
            error_message: `ambiguous_match:${decision.row.external_ref}`,
          });
        } else if (decision.action === "link") {
          await db.from("bank_import_links").insert({
            user_id: userId,
            bank_ref: decision.row.external_ref,
            transaction_id: decision.targetTransactionId,
          });
        } else if (decision.action === "insert") {
          const { data: created, error: insErr } = await db
            .from("transactions")
            .insert({
              user_id: userId,
              type: decision.row.type,
              amount: decision.row.amount,
              currency: decision.row.currency,
              description: decision.row.description,
              from_card: decision.row.from_card,
              to_card: decision.row.to_card,
              transaction_time: decision.row.transaction_time,
              category: decision.row.category,
              tags: decision.row.tags,
              bank_name: decision.row.bank_name,
              source: "import",
              external_ref: decision.row.external_ref,
            })
            .select("id")
            .single();

          if (insErr) {
            if (insErr.code === "23505") {
              inserted--;
              skipped++;
              continue;
            }
            throw insErr;
          }
          await db
            .from("bank_import_links")
            .insert({ user_id: userId, bank_ref: decision.row.external_ref, transaction_id: created.id });
        }
      }

      for (const bal of balances) {
        const { data: mapping } = await db
          .from("bank_account_mappings")
          .select("account_hint")
          .eq("user_id", userId)
          .eq("bank_name", bal.bank_name)
          .eq("deposit_number", bal.deposit_number)
          .maybeSingle();

        const resolvedHint = mapping?.account_hint || bal.account_hint || bal.deposit_number;
        const { error: balErr } = await db.rpc("record_bank_balance", {
          p_user_id: userId,
          p_bank_name: bal.bank_name,
          p_account_hint: resolvedHint,
          p_balance: bal.balance_irr,
          p_currency: "IRR",
          p_reported_at: bal.reported_at,
          p_transaction_id: null,
        });
        if (!balErr) balancesUpdated++;
      }

      await db.from("ingest_events").insert({
        user_id: userId,
        source: "bank_sync",
        status: "parsed",
        bank_name: "سامان",
        error_message: JSON.stringify({ inserted, linked, skipped, ambiguous, balancesUpdated }),
      });
    } else {
      balancesUpdated = balances.length;
    }

    return json({ ok: true, dryRun, inserted, linked, skipped, ambiguous, balancesUpdated });
  } catch (error) {
    return json(
      { ok: false, error: error instanceof Error ? error.message : "unknown_error" },
      500,
    );
  }
}

Deno.serve(handler);
