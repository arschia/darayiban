import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const USER_ID = "10000000-0000-4000-8000-000000000001";

test("D1 migration replaces partial unique index so ON CONFLICT upserts work and NULLs stay allowed", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      await readFile(new URL("./fixtures/finance-schema.sql", import.meta.url), "utf8"),
    );
    await db.query("insert into auth.users values ($1)", [USER_ID]);

    // Reproduce the pre-migration partial unique index that broke ON CONFLICT (42P10).
    await db.exec(
      "create unique index transactions_user_external_ref_uidx on public.transactions (user_id, external_ref) where external_ref is not null;",
    );

    await assert.rejects(
      db.query(
        `insert into public.transactions (user_id, type, amount, currency, transaction_time, source, external_ref)
         values ($1, 'withdrawal', 50000, 'IRR', now(), 'import', 'mobillet:1')
         on conflict (user_id, external_ref) do nothing`,
        [USER_ID],
      ),
      (err) => err?.code === "42P10",
    );

    // Apply the D1 migration.
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261220000001_transactions_external_ref_full_unique_index.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );

    // First insert succeeds.
    const first = await db.query(
      `insert into public.transactions (user_id, type, amount, currency, transaction_time, source, external_ref)
       values ($1, 'withdrawal', 50000, 'IRR', now(), 'import', 'mobillet:1')
       on conflict (user_id, external_ref) do nothing
       returning id`,
      [USER_ID],
    );
    assert.equal(first.rows.length, 1);

    // Duplicate external_ref is ignored cleanly.
    const duplicate = await db.query(
      `insert into public.transactions (user_id, type, amount, currency, transaction_time, source, external_ref)
       values ($1, 'withdrawal', 50000, 'IRR', now(), 'import', 'mobillet:1')
       on conflict (user_id, external_ref) do nothing
       returning id`,
      [USER_ID],
    );
    assert.equal(duplicate.rows.length, 0);

    // Multiple NULL external_ref rows remain allowed for the same user.
    const nullRows = await db.query(
      `insert into public.transactions (user_id, type, amount, currency, transaction_time, source, external_ref)
       values
         ($1, 'withdrawal', 10000, 'IRR', now(), 'manual', null),
         ($1, 'deposit', 20000, 'IRR', now(), 'manual', null)
       returning id`,
      [USER_ID],
    );
    assert.equal(nullRows.rows.length, 2);

    const total = await db.query(
      "select count(*)::int as cnt from public.transactions where user_id = $1",
      [USER_ID],
    );
    assert.equal(total.rows[0].cnt, 3);
  } finally {
    await db.close();
  }
});

test("bank_balances delete migration grants own-row delete and isolates other users", async () => {
  const OTHER_USER_ID = "20000000-0000-4000-8000-000000000002";
  const db = new PGlite();
  try {
    await db.exec(
      await readFile(new URL("./fixtures/finance-schema.sql", import.meta.url), "utf8"),
    );
    await db.query("insert into auth.users values ($1), ($2)", [USER_ID, OTHER_USER_ID]);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261220000003_bank_balances_delete_policy.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );

    const own = await db.query(
      `insert into public.bank_balances (user_id, bank_name, account_hint, balance, currency, reported_at)
       values ($1, 'سامان', '4444', 8883810, 'IRR', now()) returning id`,
      [USER_ID],
    );
    const other = await db.query(
      `insert into public.bank_balances (user_id, bank_name, account_hint, balance, currency, reported_at)
       values ($1, 'سامان', '9999', 500000, 'IRR', now()) returning id`,
      [OTHER_USER_ID],
    );

    await db.exec("begin");
    await db.exec("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [USER_ID]);

    const blocked = await db.query(
      "delete from public.bank_balances where id = $1 returning id",
      [other.rows[0].id],
    );
    assert.equal(blocked.rows.length, 0);

    const deleted = await db.query(
      "delete from public.bank_balances where id = $1 returning id",
      [own.rows[0].id],
    );
    assert.equal(deleted.rows.length, 1);
    await db.exec("commit");
  } finally {
    await db.close();
  }
});
