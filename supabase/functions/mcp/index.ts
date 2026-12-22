import {
  createClient,
  type SupabaseClient,
} from "npm:@supabase/supabase-js@2.112.3";
import { createMcpHandler } from "npm:@modelcontextprotocol/server@2.5.0";
import { verifyAutomationToken } from "../_shared/tokens.ts";
import { financeServer } from "./tools.ts";

export async function handle(
  request: Request,
  db: SupabaseClient,
): Promise<Response> {
  const deny = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== "https://selfmali.vercel.app") {
    return deny(403);
  }
  if (new URL(request.url).search) return deny(401);
  const bearer = /^Bearer ([A-Za-z0-9._~-]{1,256})$/i.exec(
    request.headers.get("authorization") ?? "",
  );
  try {
    const auth = await verifyAutomationToken(db, bearer?.[1], "mcp_read");
    if (!auth.ok) return deny(auth.status);
    const { data, error } = await db.rpc("take_mcp_request", {
      p_user: auth.token.user_id,
      p_token: auth.token.id,
    });
    if (error) return deny(503);
    if (data !== true) return deny(429);
    const handler = createMcpHandler(() => financeServer(db, auth.token), {
      legacy: "stateless",
      maxRequestBodySize: 32768,
    });
    const response = await handler.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(response.body, { headers, status: response.status });
  } catch {
    return deny(503);
  }
}
if (import.meta.main) {
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  Deno.serve((req) => handle(req, db));
}
