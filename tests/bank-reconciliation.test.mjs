import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  findMatchingBankImportForSms,
  planBankReconciliation,
} from "../lib/bank-reconciliation.ts";
import { verifyAutomationToken } from "../supabase/functions/_shared/tokens.ts";

const USER_ID = "10000000-0000-4000-8000-000000000001";

async function setupDb() {
  const db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/finance-schema.sql", import.meta.url), "utf8"));
  await db.exec(
    await readFile(
      new URL("../supabase/migrations/20261220000001_transactions_external_ref_full_unique_index.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL("../supabase/migrations/20261220000002_bank_sync_reconciliation.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.query("insert into auth.users values ($1)", [USER_ID]);
  return db;
}

async function applyReconciliation(db, incomingRows) {
  const { rows: existingTransactions } = await db.query(
    `select id, type, amount, bank_name, transaction_time, external_ref, deleted_at, source
     from public.transactions where user_id = $1`,
    [USER_ID],
  );
  const { rows: existingLinks } = await db.query(
    `select bank_ref, transaction_id from public.bank_import_links where user_id = $1`,
    [USER_ID],
  );

  const plan = planBankReconciliation(
    incomingRows,
    existingTransactions.map((r) => ({ ...r, transaction_time: new Date(r.transaction_time).toISOString() })),
    existingLinks,
  );

  for (const decision of plan.decisions) {
    if (decision.action === "insert") {
      const { rows: created } = await db.query(
        `insert into public.transactions (
          user_id, type, amount, currency, description, from_card, to_card,
          transaction_time, category, tags, bank_name, source, external_ref
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        returning id`,
        [
          USER_ID,
          decision.row.type,
          decision.row.amount,
          "IRR",
          decision.row.description,
          decision.row.from_card,
          decision.row.to_card,
          decision.row.transaction_time,
          decision.row.category,
          decision.row.tags,
          decision.row.bank_name,
          "import",
          decision.row.external_ref,
        ],
      );
      await db.query(
        `insert into public.bank_import_links (user_id, bank_ref, transaction_id) values ($1,$2,$3)`,
        [USER_ID, decision.row.external_ref, created[0].id],
      );
    } else if (decision.action === "link") {
      await db.query(
        `insert into public.bank_import_links (user_id, bank_ref, transaction_id) values ($1,$2,$3)`,
        [USER_ID, decision.row.external_ref, decision.targetTransactionId],
      );
    } else if (decision.action === "ambiguous") {
      await db.query(
        `insert into public.ingest_events (user_id, source, status, bank_name, error_message)
         values ($1, 'bank_sync', 'ambiguous', $2, $3)`,
        [USER_ID, decision.row.bank_name, `ambiguous:${decision.row.external_ref}`],
      );
    }
  }
  return plan;
}

const mkTx = (id, overrides = {}) => ({
  external_ref: `mobillet:${id}`,
  type: "withdrawal",
  amount: 250000,
  currency: "IRR",
  bank_name: "سامان",
  transaction_time: "2026-12-01T10:00:00.000Z",
  description: "خرید نمونه",
  from_card: "4444",
  to_card: null,
  category: "سایر",
  tags: ["موبایلت"],
  source: "import",
  ...overrides,
});

test("reconciles exact duplicate, near-time SMS match, trash exclusion, and idempotency in PGlite", async () => {
  const db = await setupDb();
  try {
    // Existing SMS transaction at 10:05 (5 mins from Mobillet 10:00)
    await db.query(
      `insert into public.transactions (id, user_id, type, amount, currency, bank_name, transaction_time, source, external_ref)
       values ('aaaaaaaa-0000-4000-8000-000000000001', $1, 'withdrawal', 250000, 'IRR', 'سامان', '2026-12-01T10:05:00.000Z', 'iphone_shortcut', 'sms-hash-1')`,
      [USER_ID],
    );
    // Deleted (trash) SMS transaction at 12:00 - must NOT be linked!
    await db.query(
      `insert into public.transactions (id, user_id, type, amount, currency, bank_name, transaction_time, source, external_ref, deleted_at)
       values ('bbbbbbbb-0000-4000-8000-000000000002', $1, 'withdrawal', 990000, 'IRR', 'سامان', '2026-12-01T12:00:00.000Z', 'iphone_shortcut', 'sms-hash-trash', now())`,
      [USER_ID],
    );

    const batch = [
      mkTx("tx1"), // matches SMS at 10:05 (delta 5m) -> link
      mkTx("tx2", { amount: 990000, transaction_time: "2026-12-01T12:01:00.000Z" }), // trashed SMS ignored -> insert new
      mkTx("tx3", { type: "deposit", amount: 5000000, transaction_time: "2026-12-01T15:00:00.000Z" }), // no SMS -> insert new
    ];

    const first = await applyReconciliation(db, batch);
    assert.deepEqual(first.counts, { inserted: 2, linked: 1, skipped: 0, ambiguous: 0 });

    // SMS row kept its original external_ref
    const { rows: smsRow } = await db.query(
      `select external_ref from public.transactions where id = 'aaaaaaaa-0000-4000-8000-000000000001'`,
    );
    assert.equal(smsRow[0].external_ref, "sms-hash-1");

    // Second run of the exact same batch is 100% idempotent
    const second = await applyReconciliation(db, batch);
    assert.deepEqual(second.counts, { inserted: 0, linked: 0, skipped: 3, ambiguous: 0 });
  } finally {
    await db.close();
  }
});

test("handles two identical purchases minutes apart without silent merge and flags ambiguous collisions", async () => {
  const db = await setupDb();
  try {
    // Case A: Two SMS rows and two Mobillet rows 6 minutes apart -> clean 1-to-1 match by smallest delta
    await db.query(
      `insert into public.transactions (id, user_id, type, amount, currency, bank_name, transaction_time, source, external_ref)
       values
         ('11111111-0000-4000-8000-000000000001', $1, 'withdrawal', 150000, 'IRR', 'سامان', '2026-12-02T08:00:20.000Z', 'iphone_shortcut', 'sms-coffee-1'),
         ('11111111-0000-4000-8000-000000000002', $1, 'withdrawal', 150000, 'IRR', 'سامان', '2026-12-02T08:06:20.000Z', 'iphone_shortcut', 'sms-coffee-2')`,
      [USER_ID],
    );
    const cleanPair = await applyReconciliation(db, [
      mkTx("coffee1", { amount: 150000, transaction_time: "2026-12-02T08:00:00.000Z" }),
      mkTx("coffee2", { amount: 150000, transaction_time: "2026-12-02T08:06:00.000Z" }),
    ]);
    assert.deepEqual(cleanPair.counts, { inserted: 0, linked: 2, skipped: 0, ambiguous: 0 });

    // Case B: Two Mobillet buys competing for 1 SMS row within 20m -> flagged ambiguous, nothing inserted/linked
    await db.query(
      `insert into public.transactions (id, user_id, type, amount, currency, bank_name, transaction_time, source, external_ref)
       values ('22222222-0000-4000-8000-000000000001', $1, 'withdrawal', 330000, 'IRR', 'سامان', '2026-12-02T14:03:00.000Z', 'iphone_shortcut', 'sms-single')`,
      [USER_ID],
    );
    const collision = await applyReconciliation(db, [
      mkTx("ambig1", { amount: 330000, transaction_time: "2026-12-02T14:00:00.000Z" }),
      mkTx("ambig2", { amount: 330000, transaction_time: "2026-12-02T14:05:00.000Z" }),
    ]);
    assert.deepEqual(collision.counts, { inserted: 0, linked: 0, skipped: 0, ambiguous: 2 });

    const { rows: events } = await db.query(
      `select status from public.ingest_events where user_id = $1 and status = 'ambiguous'`,
      [USER_ID],
    );
    assert.equal(events.length, 2);
  } finally {
    await db.close();
  }
});

test("reverse direction detects late SMS arriving after Mobillet import", () => {
  const result = findMatchingBankImportForSms(
    {
      type: "withdrawal",
      amount: 420000,
      bank_name: "سامان",
      transaction_time: "2026-12-05T11:04:00.000Z",
    },
    [
      {
        id: "tx-mobillet-1",
        type: "withdrawal",
        amount: 420000,
        bank_name: "سامان",
        transaction_time: "2026-12-05T11:00:00.000Z",
        external_ref: "mobillet:999",
        deleted_at: null,
        source: "import",
      },
    ],
  );
  assert.deepEqual(result, { matchId: "tx-mobillet-1", ambiguous: false });
});

test("verifyAutomationToken enforces valid hash and required scope", async () => {
  const fakeDb = (row) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          is: () => ({
            maybeSingle: async () => ({ data: row, error: null }),
          }),
        }),
      }),
    }),
  });

  const missing = await verifyAutomationToken(fakeDb(null), "", "bank_sync");
  assert.deepEqual(missing, { ok: false, status: 401, error: "missing_token" });

  const invalid = await verifyAutomationToken(fakeDb(null), "bad-token", "bank_sync");
  assert.deepEqual(invalid, { ok: false, status: 401, error: "invalid_token" });

  const wrongScope = await verifyAutomationToken(
    fakeDb({ id: "t1", user_id: USER_ID, scopes: ["sms"] }),
    "valid-token",
    "bank_sync",
  );
  assert.deepEqual(wrongScope, { ok: false, status: 403, error: "scope_forbidden" });

  const allowed = await verifyAutomationToken(
    fakeDb({ id: "t1", user_id: USER_ID, scopes: ["sms", "bank_sync"] }),
    "valid-token",
    "bank_sync",
  );
  assert.equal(allowed.ok, true);
});
