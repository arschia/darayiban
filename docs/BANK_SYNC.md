# Bank Sync (Saman Mobillet) — Security & Architecture Notes

## Phase 1 Hardening Summary

The following defects from the initial Mobillet prototype were resolved before building the Phase 2/3 capture and reconciliation pipeline:

1. **Full Unique Index on `transactions(user_id, external_ref)` (D1):**
   - Migration [`20261220000001_transactions_external_ref_full_unique_index.sql`](../supabase/migrations/20261220000001_transactions_external_ref_full_unique_index.sql) replaces the previous partial unique index (`WHERE external_ref IS NOT NULL`) with a standard unique index on `(user_id, external_ref)`.
   - PostgREST/Postgres `INSERT ... ON CONFLICT (user_id, external_ref) DO NOTHING` now works without error `42P10`, while multiple manual transactions with `external_ref IS NULL` remain distinct in Postgres.
   - Rule: never use a partial unique index as an upsert conflict target.

2. **Capacitor Static Export Compatibility (D2):**
   - [`scripts/android-web-build.mjs`](../scripts/android-web-build.mjs) temporarily moves server-only routes (`app/api` and `app/mobillet-test`) aside during `CAPACITOR_BUILD=1` (`output: "export"`) and restores them in a `finally` block so the working tree stays clean and Android APK builds succeed without bundling server API code.

3. **Mandatory Encrypted Session Cookies (D3):**
   - Removed the unencrypted `plain.` fallback branch from [`lib/mobillet.ts`](../lib/mobillet.ts).
   - `MOBILLET_COOKIE_SECRET` (minimum 32 characters) is enforced at runtime; missing or short secrets fail closed with HTTP `503`.
   - Cookies use `httpOnly: true`, `sameSite: "strict"`, `secure` in production, narrow `path: "/api/mobillet"`, and a short `maxAge` (15 minutes).

4. **Web Route Authentication, Feature Gate, Rate Limiting & Allow-Lists (D4):**
   - `/api/mobillet` verifies the caller's Supabase `Authorization: Bearer <token>` server-side via `supabase.auth.getUser(token)` and rejects unauthenticated callers (`401`).
   - `MOBILLET_WEB_ENABLED` defaults to **off** in production (`404` on both `/api/mobillet` and `/mobillet-test` via `notFound()`) and **on** in local development.
   - In-memory sliding-window rate limiting (`30 req/min` per user and IP) and a `3` failed logins per hour lockout (`429` with zero upstream calls) guard `/api/mobillet`. Note: in serverless deployments, in-memory limits are best-effort per Node instance.
   - [`lib/mobillet.ts`](../lib/mobillet.ts) enforces strict GET (`config`, `account/deposits`, `transactions`) and POST (`user/login`, `verification/generate-code`, `user/verify-mobile`) upstream allow-lists and rejects path traversal (`..`), query strings, and non-matching origins.

5. **Canonical Bank Name & Secret Redaction (D6 partly):**
   - `normalizeMobilletTransaction()` uses `"سامان"` (matching `supabase/functions/ingest-sms/parser.ts`).
   - `redactSecrets()` strips control characters, bearer tokens, secret fields, 16-digit card numbers, and `IR` + 24-digit IBANs, and `MobilletError` never echoes raw upstream response messages or bodies.
