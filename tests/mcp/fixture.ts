// In-memory PostgREST substitute for Deno tests and local Inspector runs only.
import { createClient } from "npm:@supabase/supabase-js@2.112.3";
import { sha256Hex } from "../../supabase/functions/_shared/tokens.ts";
import { handle } from "../../supabase/functions/mcp/index.ts";

export const audit: Record<string, unknown>[] = [];
const tokens = await Promise.all(
  [
    "alice",
    "bob",
    "expired",
    "revoked",
    "sms",
    "missing",
    "null",
    "mixed",
    "limited",
    "pages",
  ].map(async (name) => ({
    id: name,
    user_id: name,
    token_hash: await sha256Hex(name),
    scopes: name === "sms"
      ? ["sms", "bank_sync"]
      : name === "missing"
      ? undefined
      : name === "null"
      ? null
      : name === "mixed"
      ? ["mcp_read", "sms"]
      : ["mcp_read"],
    revoked_at: name === "revoked" ? "2020-01-01" : null,
    expires_at: name === "expired" ? "2020-01-01" : "2099-01-01",
  })),
);
const rows = ["alice", "bob"].map((name, i) => ({
  id: name,
  user_id: name,
  description: name + " ۱۲۳۴-۵۶۷۸-۹۰۱۲-۳۴۵۶",
  tags: ["food", "m:term:12345"],
  category: name,
  currency: "IRR",
  transaction_time: "2026-01-01T21:00:00Z",
  amount: 100 * (i + 1),
  type: "withdrawal",
  name,
  period_start: "2026-01-02",
  period_end: "2026-01-02",
  tag: "food",
  bank_name: name,
  notes: name,
  asset_type: "gold",
  title: name,
  deleted_at: null,
  token_hash: "hidden",
  from_card: "hidden",
}));
const db = createClient("http://localhost:54321", "test-only", {
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const table = url.pathname.split("/").pop();
      const p = url.searchParams;
      if (table === "automation_tokens") {
        const row = tokens.find((t) =>
          "eq." + t.token_hash === p.get("token_hash") &&
          (!p.has("revoked_at") || !t.revoked_at)
        );
        return Response.json(row ? [row] : []);
      }
      if (table === "take_mcp_request") {
        return Response.json(
          JSON.parse(String(init?.body)).p_token !== "limited",
        );
      }
      if (table === "mcp_audit_log") {
        audit.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 201 });
      }
      const data = table === "transactions"
        ? [
          ...rows,
          ...Array.from(
            { length: 105 },
            (_, i) => ({ ...rows[0], user_id: "pages", amount: 10 * (i + 1) }),
          ),
          { ...rows[0], deleted_at: "2026-01-02" },
        ]
        : rows;
      const selected = data.filter((r) =>
        (!p.has("type") || p.get("type") === "eq." + r.type) &&
        (!p.has("user_id") || p.get("user_id") === "eq." + r.user_id) &&
        (!p.has("deleted_at") || !r.deleted_at)
      );
      return Response.json(
        selected.slice(
          Number(p.get("offset") ?? 0),
          Number(p.get("offset") ?? 0) + Number(p.get("limit") ?? 500),
        ),
      );
    },
  },
});
export const serve = (req: Request) => handle(req, db);
if (import.meta.main) Deno.serve({ hostname: "127.0.0.1", port: 8491 }, serve);
