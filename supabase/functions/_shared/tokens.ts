export type VerifiedToken = {
  id: string;
  user_id: string;
  scopes?: string[] | null;
};

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyAutomationToken(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  rawToken: string | null | undefined,
  requiredScope: "sms" | "bank_sync" | "mcp_read",
): Promise<
  | { ok: true; token: VerifiedToken }
  | { ok: false; status: 401 | 403; error: string }
> {
  const trimmed = rawToken?.trim();
  if (!trimmed) {
    return { ok: false, status: 401, error: "missing_token" };
  }
  const tokenHash = await sha256Hex(trimmed);
  const { data: tokenRow, error } = await db
    .from("automation_tokens")
    .select("id,user_id,scopes,expires_at")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (error || !tokenRow) {
    return { ok: false, status: 401, error: "invalid_token" };
  }
  const { scopes, expires_at } = tokenRow;
  if (
    (expires_at != null && !(Date.parse(expires_at) > Date.now())) ||
    (requiredScope === "mcp_read" && !expires_at)
  ) {
    return { ok: false, status: 401, error: "invalid_token" };
  }
  if (
    requiredScope &&
    (!Array.isArray(scopes) || !scopes.includes(requiredScope) ||
      (scopes.includes("mcp_read") && scopes.length !== 1))
  ) {
    return { ok: false, status: 403, error: "scope_forbidden" };
  }
  return { ok: true, token: tokenRow as VerifiedToken };
}
