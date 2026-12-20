import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.112.3";
import { verifyAutomationToken } from "../_shared/tokens.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const MAX_BATCH = 100;
const MATCH_WINDOW_MS = 20 * 60 * 1000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-selfmali-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ValidTx = {
  external_ref: string;
  type: "deposit" | "withdrawal";
  amount: number;
  currency: "IRR";
  bank_name: string;
  transaction_time: string;
  description: string | null;
  from_card: string | null;
  to_card: string | null;
  category: string;
  tags: string[];
  source: "import";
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

function validateTransaction(raw: unknown): ValidTx | null {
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

    const txs: ValidTx[] = [];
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

    let inserted = 0;
    let linked = 0;
    let skipped = 0;
    let ambiguous = 0;
    let balancesUpdated = 0;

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
            .is("deleted_at", null)
            .gte("transaction_time", minWindow)
            .lte("transaction_time", maxWindow),
        ])
      : [{ data: [] }, { data: [] }];

    const linkedRefs = new Set((existingLinks ?? []).map((l: { bank_ref: string }) => l.bank_ref));
    const linkedTxIds = new Set((existingLinks ?? []).map((l: { transaction_id: string }) => l.transaction_id));
    const existingRefs = new Set(
      (existingPool ?? []).map((t: { external_ref: string | null }) => t.external_ref).filter(Boolean),
    );
    const pool = (existingPool ?? []).filter((t: { id: string }) => !linkedTxIds.has(t.id));

    for (const row of txs) {
      if (linkedRefs.has(row.external_ref) || existingRefs.has(row.external_ref)) {
        skipped++;
        continue;
      }
      const rTime = Date.parse(row.transaction_time);
      const matches = pool
        .filter(
          (c: { bank_name: string | null; type: string; amount: number | string; transaction_time: string }) =>
            c.bank_name === row.bank_name &&
            c.type === row.type &&
            Math.round(Number(c.amount)) === row.amount &&
            Math.abs(Date.parse(c.transaction_time) - rTime) <= MATCH_WINDOW_MS,
        )
        .sort(
          (a: { transaction_time: string }, b: { transaction_time: string }) =>
            Math.abs(Date.parse(a.transaction_time) - rTime) - Math.abs(Date.parse(b.transaction_time) - rTime),
        );

      if (matches.length > 1) {
        ambiguous++;
        if (!dryRun) {
          await db.from("ingest_events").insert({
            user_id: userId,
            source: "bank_sync",
            status: "ambiguous",
            bank_name: row.bank_name,
            error_message: `ambiguous_match:${row.external_ref}`,
          });
        }
        continue;
      }

      if (matches.length === 1) {
        linked++;
        linkedRefs.add(row.external_ref);
        linkedTxIds.add(matches[0].id);
        if (!dryRun) {
          await db
            .from("bank_import_links")
            .insert({ user_id: userId, bank_ref: row.external_ref, transaction_id: matches[0].id });
        }
        continue;
      }

      inserted++;
      linkedRefs.add(row.external_ref);
      existingRefs.add(row.external_ref);
      if (!dryRun) {
        const { data: created, error: insErr } = await db
          .from("transactions")
          .insert({
            user_id: userId,
            type: row.type,
            amount: row.amount,
            currency: row.currency,
            description: row.description,
            from_card: row.from_card,
            to_card: row.to_card,
            transaction_time: row.transaction_time,
            category: row.category,
            tags: row.tags,
            bank_name: row.bank_name,
            source: "import",
            external_ref: row.external_ref,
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
          .insert({ user_id: userId, bank_ref: row.external_ref, transaction_id: created.id });
      }
    }

    if (!dryRun) {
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
