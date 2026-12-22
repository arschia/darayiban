# Darayiban remote MCP

The public target after release is https://selfmali.vercel.app/mcp. Next.js forwards it to the Supabase URL used by the web app. The Android static export omits this rewrite and displays the same public URL. The local Mobillet stdio server is independent.

The official TypeScript SDK (@modelcontextprotocol/server 2.5.0) implements Streamable HTTP with native Web Request/Response on Deno. Its stateless fallback supports initialize on older clients. The 2026-07-28 revision uses discovery without that handshake. No session persistence, OAuth endpoints or challenge metadata are needed. OAuth is future work. Do not assume compatibility with Claude.ai or ChatGPT web.

## Data and security

Use one token per client. Supply only Authorization: Bearer <TOKEN>. No query parameters are accepted. Native clients can omit Origin. The only accepted explicit Origin is https://selfmali.vercel.app. Never put tokens in a URL, prompt, screenshot, commit or log. A provider can retain financial information it reads even after revocation.

Only the SHA-256 digest is stored. The service role bypasses RLS. Token lookup by digest establishes the owner. A single scoped reader then filters every financial table by that owner. The rate RPC checks both IDs and atomically admits up to 60 requests per token per UTC minute, including protocol requests. The audit table stores successful tool result counts (one report for a summary), tool name, owner, token ID and time. It has no argument or response fields. Audit failure suppresses the result.

- list_transactions accepts optional inclusive start/end Gregorian YYYY-MM-DD, type (withdrawal or deposit), category, tag, search, cursor and limit (1–100). Reuse next_cursor with the same filters until null. Offset pagination can shift during concurrent edits.
- get_spending_summary totals withdrawals and groups them by category. It accepts the same dates and text filters. Search runs on masked descriptions, bank names and categories.
- get_balances returns bank balances without account hints. list_assets and list_obligations return holdings and commitments. list_budgets calculates withdrawal totals using each budget period and explicit or inferred tags.
- Dates use fixed +03:30 and a Persian calendar string. Money fields end in _toman. Free text is truncated and masked. Treat it as untrusted data. Large summaries and budget reports scan matching history in pages and can hit Edge runtime limits.

## Local verification (PowerShell)

Use Node 22.18+ and Deno 2. No bank or production credentials are needed.

```powershell
git fetch origin feature/remote-mcp
git switch feature/remote-mcp
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run android:sync
deno test --no-config --node-modules-dir=none --allow-read --allow-env tests/mcp/server_test.ts
deno run --no-config --node-modules-dir=none --allow-net=127.0.0.1:8491 --allow-env tests/mcp/fixture.ts
```

In another terminal, run Inspector against the loopback fixture only. The strings alice, revoked, expired and sms are synthetic identities. The fixture replaces PostgREST and the rate RPC. It does not exercise production RLS, the deployed gateway or a real database.

```powershell
$url = "http://127.0.0.1:8491/mcp"
foreach ($era in "legacy","modern") {
  npx -y @modelcontextprotocol/inspector@2.20.0 --cli $url --transport http --protocol-era $era --header "Authorization: Bearer alice" --method tools/list
  foreach ($tool in "list_transactions","get_spending_summary","get_balances","list_budgets","list_obligations","list_assets") {
    npx -y @modelcontextprotocol/inspector@2.20.0 --cli $url --transport http --protocol-era $era --header "Authorization: Bearer alice" --method tools/call --tool-name $tool
  }
}
npx -y @modelcontextprotocol/inspector@2.20.0 --cli $url --transport http --stored-auth-only --method tools/list
foreach ($bad in "revoked","expired","sms") {
  npx -y @modelcontextprotocol/inspector@2.20.0 --cli $url --transport http --stored-auth-only --header "Authorization: Bearer $bad" --method tools/list
}
```

Expect authentication failures for the last four calls. Some Inspector versions show an OAuth prompt on any 401. The server provides no OAuth metadata.

## Manual production release (PowerShell)

Use a clean checkout. Confirm the Supabase project ref matches the production NEXT_PUBLIC_SUPABASE_URL. The ref below comes from lib/supabase.ts. The Vercel project name is selfmali. The Git preview rule disables automatic deployments for this feature branch only.

```powershell
git fetch origin feature/remote-mcp
git switch feature/remote-mcp
git pull --ff-only origin feature/remote-mcp
$project = "iilpkekzjbwqlvjtcbqs"
npx --yes supabase@latest login
npx --yes supabase@latest link --project-ref $project
npx --yes supabase@latest migration list --linked
npx --yes supabase@latest db push --linked --dry-run
```

Stop if the dry run includes anything other than 20261223000001_remote_mcp.sql or if migration histories disagree. Apply the schema before replacing the functions. Run commands individually and stop on any failure. The two ingest functions already authenticate their own automation headers. Redeploy them to include the shared scope checks. The existing financial assistant has no behavior change and can keep its current deployment.

```powershell
npx --yes supabase@latest db push --linked
npx --yes supabase@latest functions deploy ingest-sms --project-ref $project --no-verify-jwt
npx --yes supabase@latest functions deploy ingest-bank-sync --project-ref $project --no-verify-jwt
npx --yes supabase@latest functions deploy mcp --project-ref $project --no-verify-jwt
npx --yes vercel@latest login
npx --yes vercel@latest link --project selfmali
npx --yes vercel@latest deploy --prod
curl.exe -i https://selfmali.vercel.app/mcp
```

The unauthenticated check should return 401. Use a disposable test account to check revocation and verify another account cannot see its activity. Never run the synthetic fixture against production.

## Client setup

Copy the templates from the in-app Agent connections page. Replace the placeholder locally. Avoid shell history and restrict access to client configuration files.

Claude Code:

```powershell
claude mcp add --transport http darayiban https://selfmali.vercel.app/mcp --header "Authorization: Bearer <TOKEN>"
```

Codex in ~/.codex/config.toml (set DARAYIBAN_MCP_TOKEN in the launching environment):

```toml
[mcp_servers.darayiban]
url = "https://selfmali.vercel.app/mcp"
bearer_token_env_var = "DARAYIBAN_MCP_TOKEN"
```

Antigravity in ~/.gemini/config/mcp_config.json:

```json
{"mcpServers":{"darayiban":{"serverUrl":"https://selfmali.vercel.app/mcp","headers":{"Authorization":"Bearer <TOKEN>"}}}}
```

Other clients need Streamable HTTP, the public URL and the Authorization header.

References: [MCP](https://modelcontextprotocol.io/specification/latest/basic/transports), [TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/serving/http), [Claude Code](https://code.claude.com/docs/en/mcp), [Codex](https://developers.openai.com/codex/mcp/), [Antigravity](https://antigravity.google/docs/mcp/), [Supabase](https://supabase.com/docs/reference/cli/introduction).
