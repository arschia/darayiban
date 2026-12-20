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

---

## Phase 3.4 Reconciliation & Live Balance Design

### 1. Identity Mapping (`bank_account_mappings` + `deposit.card.pan`)
- Saman SMS alerts report `bank_name = "سامان"` and use the card number found in the SMS text as `account_hint`.
- `GET account/deposits` includes `deposits[].card.pan` / `securePan` alongside `deposits[].number`. We derive the default `account_hint` from the card's last 4 digits (or `deposit.number` when no card is attached) and also provide `public.bank_account_mappings(user_id, bank_name, deposit_number, account_hint, label)` with `unique (user_id, bank_name, deposit_number)` so users can customize/override deposit-to-SMS mappings.

### 2. Matching Rule (Mobillet -> Existing SMS Row)
A Mobillet transaction matches an existing row only when ALL of the following hold:
- Same `user_id`
- Same canonical `bank_name` (`"سامان"`)
- Same direction (`type`: `"deposit"` or `"withdrawal"`)
- Exact same integer amount in `IRR`
- `abs(Δt) <= 20 minutes` (`1200` seconds)
- Target row is active (`deleted_at IS NULL`) and not already linked in `bank_import_links`.

### 3. One-to-One Assignment & Ambiguity Handling
- Candidates are assigned one-to-one by smallest `abs(Δt)`.
- Ties (`Δt1 === Δt2`) or colliding rows (e.g., 2 Mobillet rows overlapping 1 SMS row within 20 minutes) are **never merged silently**: nothing destructive is written, and an `ingest_events` row with `status = 'ambiguous'` is logged for manual inspection.

### 4. Link Storage (`bank_import_links`)
- Table `public.bank_import_links(user_id, bank_ref, transaction_id, created_at)` with full `unique (user_id, bank_ref)` constraint.
- Linking preserves the SMS row's original `external_ref` (message SHA-256 fingerprint) so late SMS retries remain idempotent.
- Per-transaction algorithm:
  1. Skip if `mobillet:<id>` is already in `bank_import_links` or `transactions.external_ref`.
  2. Link if a unique SMS candidate matches within ±20m.
  3. Log `ambiguous` if multiple candidates tie/collide.
  4. Otherwise insert a new `transactions` row (`source = 'import'`, `external_ref = 'mobillet:<id>'`) and record the link in `bank_import_links`.

### 5. Reverse Direction (`ingest-sms` -> Existing Mobillet Row) — Proposal Pending Approval
- Note: Per Stop Conditions, `supabase/functions/ingest-sms/index.ts` has **not** been modified yet.
- Proposed flow (gated behind `ENABLE_BANK_IMPORT_SMS_DEDUPE=1`): when an SMS arrives after Mobillet already imported the transaction, `findMatchingBankImportForSms()` checks for a non-deleted `mobillet:*` row matching `(user_id, bank_name, type, amount, abs(Δt) <= 20m)` and ignores the SMS with `reason: "duplicate_bank_import"`.

### 6. Token Scopes Proposal (`automation_tokens.scopes`)
- Migration `20261220000002_bank_sync_reconciliation.sql` adds `scopes text[] not null default array['sms', 'bank_sync']`. Once applied, `ingest-bank-sync` enforces `"bank_sync"` scope, and `ingest-sms` can enforce `"sms"` scope once approved.

### 7. Dry-Run Report Mode
- Passing `--dry-run` in `tools/mobillet-bridge/cli.mjs` (or `dryRun: true` in `ingest-bank-sync`) computes `{ inserted, linked, skipped, ambiguous, balancesUpdated }` without modifying `transactions`, `bank_import_links`, `bank_balances`, or `ingest_events`.
