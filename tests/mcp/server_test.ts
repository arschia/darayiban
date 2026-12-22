import assert from "node:assert/strict";
import { audit, serve } from "./fixture.ts";
import { verifyAutomationToken } from "../../supabase/functions/_shared/tokens.ts";

function call(
  token: string,
  name = "list_transactions",
  args = {},
  extra = {},
  query = "",
) {
  return serve(
    new Request("http://localhost/mcp" + query, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(token ? { authorization: "Bearer " + token } : {}),
        ...extra,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );
}
Deno.test("deny unauthenticated, revoked, expired, missing, mixed or wrong scopes and untrusted origins", async () => {
  for (
    const [token, status] of Object.entries({
      "": 401,
      unknown: 401,
      revoked: 401,
      expired: 401,
      missing: 403,
      null: 403,
      mixed: 403,
      sms: 403,
      limited: 429,
    })
  ) {
    const r = await call(token);
    assert.equal(r.status, status, token);
    assert.equal(await r.text(), "");
    assert.equal(r.headers.has("www-authenticate"), false);
  }
  assert.equal(
    (await call("alice", "list_assets", {}, { origin: "https://evil.invalid" }))
      .status,
    403,
  );
  assert.equal(
    (await call("alice", "list_assets", {}, {}, "?token=alice")).status,
    401,
  );
  assert.equal(
    (await call("", "list_assets", {}, { "x-selfmali-token": "alice" })).status,
    401,
  );
});
Deno.test("both ingest handlers require their own scope and reject MCP", async () => {
  for (const scope of ["sms", "bank_sync"] as const) {
    const source = await Deno.readTextFile(
      new URL(
        "../../supabase/functions/ingest-" + scope.replace("_", "-") +
          "/index.ts",
        import.meta.url,
      ),
    );
    assert.match(
      source,
      new RegExp('verifyAutomationToken\\([^;]*"' + scope + '"'),
    );
    const db = {
      from: () => db,
      select: () => db,
      eq: () => db,
      is: () => db,
      maybeSingle: () => ({
        data: { scopes: ["mcp_read"], expires_at: "2099-01-01" },
      }),
    };
    assert.equal((await verifyAutomationToken(db, "test", scope)).ok, false);
  }
});
Deno.test("each tool isolates both users, excludes trash and masks sensitive data", async () => {
  for (const user of ["alice", "bob"]) {
    for (
      const name of [
        "list_transactions",
        "get_balances",
        "list_assets",
        "list_budgets",
        "list_obligations",
        "get_spending_summary",
      ]
    ) {
      const r = await call(user, name);
      assert.equal(r.status, 200);
      const body = await r.text();
      const message = JSON.parse(body.replace(/^.*?data: /s, "").trim());
      const rows = JSON.parse(message.result.content[0].text).rows;
      assert.equal(rows.length, 1);
      assert.match(body, new RegExp(user));
      assert.doesNotMatch(body, /hidden|۱۲۳۴|m:term|token_hash|from_card/);
      assert.ok(!body.includes(user === "alice" ? "bob" : "alice"));
      const amount = user === "alice" ? 10 : 20;
      if (name === "list_transactions") {
        assert.equal(rows[0].amount_toman, amount);
        assert.equal(rows[0].transaction_time, "2026-01-02T00:30:00.000+03:30");
        assert.ok(rows[0].transaction_time_persian);
      }
      if (name === "list_budgets") assert.equal(rows[0].spent_toman, amount);
      if (name === "get_spending_summary") {
        assert.equal(rows[0].total_toman, amount);
      }
      assert.deepEqual(audit.at(-1), {
        user_id: user,
        token_id: user,
        tool_name: name,
        result_count: 1,
      });
    }
  }
});

Deno.test("pagination, category, tag, type, search and strict input schema", async () => {
  async function result(args: Record<string, unknown>) {
    const response = await call("pages", "list_transactions", args);
    const message = JSON.parse(
      (await response.text()).replace(/^.*?data: /s, "").trim(),
    );
    if (message.error || message.result.isError) return null;
    return JSON.parse(message.result.content[0].text);
  }
  const first = await result({ category: "alice", tag: "food", search: "ali" });
  assert.equal(first.rows.length, 100);
  assert.equal(first.next_cursor, 100);
  const second = await result({
    category: "alice",
    tag: "food",
    search: "ali",
    cursor: first.next_cursor,
  });
  assert.equal(second.rows.length, 5);
  assert.equal(second.rows[0].amount_toman, 101);
  assert.equal(second.next_cursor, null);
  for (
    const f of [{ type: "deposit" }, { category: "bob" }, {
      tag: "m:term:12345",
    }, { search: "۱۲۳۴" }]
  ) {
    assert.equal((await result(f)).rows.length, 0);
  }
  for (
    const f of [{ limit: 101 }, { user_id: "bob" }, { start: "2026-02-30" }]
  ) {
    assert.equal(await result(f), null);
  }
});
