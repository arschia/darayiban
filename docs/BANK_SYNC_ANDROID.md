# Android On-Device Bank Sync — Design Proposal (Phase 5)

Status: **Proposal only (no implementation until explicitly approved).**

## 1. Why an On-Device Android Client

1. **Iranian IP natively:** The Android app runs directly on the user's phone inside Iran, avoiding Vercel's non-Iranian egress block without hosting an external relay.
2. **Header and CORS control:** Upstream Mobillet requests require non-CORS browser-forbidden headers (`origin: https://app.sb24.com`, `referer: https://app.sb24.com/`, `deviceUid`, `ecPublicKey`, custom cookies) and `redirect: error`. Native Android HTTP bypasses WebView CORS limits cleanly.
3. **Cryptographic primitive availability:** Mobillet's handshake combines `secp384r1` ECDH with **RSAES-PKCS1-v1_5** password sealing (`RSA/ECB/PKCS1Padding`). Browser/WebView `SubtleCrypto` omits RSA-PKCS1 encryption (only RSA-OAEP is supported), whereas Android's JCA (`javax.crypto.Cipher` / `java.security`) provides both natively.

## 2. Proposed Native Module Architecture

Reuse the existing patterns in `android/app/src/main/java/app/darayiban/mobile/`:

- **Capacitor Plugin (`MobilletBridgePlugin.kt`, registered in `MainActivity.java`):**
  - Exposes interactive auth & sync methods to the TypeScript UI only when explicitly triggered by the user: `getSessionStatus()`, `login(username, password)`, `requestOtp()`, `verifyOtp(code)`, `syncMonthOrDays(fromDate, toDate)`, `logout()`.
  - Login happens exclusively on-device in memory; raw username, password, and OTP codes are never persisted or logged.
- **Native Crypto Helper (`MobilletCrypto.kt` using `java.security` + `javax.crypto`):**
  - **ECDH (`config` handshake):** `KeyPairGenerator.getInstance("EC")` initialized with `ECGenParameterSpec("secp384r1")`. Exports local SPKI public key as DER bytes (base64 header `ecPublicKey`), decodes peer SPKI DER via `KeyFactory.getInstance("EC")` + `X509EncodedKeySpec`, and derives the shared secret with `KeyAgreement.getInstance("ECDH")`.
  - **Password sealing:** Decodes server RSA SPKI key via `X509EncodedKeySpec` and seals `<credential + secret>` UTF-8 bytes with `Cipher.getInstance("RSA/ECB/PKCS1Padding")`, matching `sealPassword()` in `lib/mobillet.ts`.
- **Native HTTP Client (`MobilletHttpClient.kt`, modeled after `SmsHttpClient.kt`):**
  - Uses `HttpURLConnection` (or `OkHttp`) with `instanceFollowRedirects = false`, pinned base URL `https://mobillet.sb24.com/`, 25 s read timeout, and sequential pacing (`>= 1000 ms` delay between requests).
  - Enforces the exact same strict route allow-list as `lib/mobillet.ts` **before** opening any socket:
    - `GET`: `config`, `account/deposits`, `transactions`
    - `POST`: `user/login`, `verification/generate-code`, `user/verify-mobile`
  - Rejects redirects, path traversal, any write/transfer/payment path, and stops immediately on code `1403` (OTP required) or `-401`/`-412` (session expired) with zero automatic login retries.
- **Encrypted Session Persistence (generalizing `SecureTokenStore.kt`):**
  - Today `SecureTokenStore.kt` wraps `SharedPreferences` with Android Keystore AES-256-GCM under a single key/alias for the SMS automation token.
  - Extend it into keyed slots (or a dedicated `MobilletSessionStore` backed by a distinct Keystore alias `darayiban_mobillet_session_key`):
    - Slot A: existing SMS ingestion config (`x-selfmali-token` scoped `sms`, endpoint URL).
    - Slot B: optional `bank_sync` automation token scoped strictly to `bank_sync` (so a compromised token cannot forge SMS events or bypass Postgres RLS).
    - Slot C: Mobillet session envelope (`deviceUid`, `accessToken`, `expiresAt`, `trustedDevice`, session cookies, derived ECDH secret & server public key). Cleared cleanly on `logout()`.
- **Optional Scheduled Pull (`WorkManager`, modeled after `SmsUploadWorker.kt`):**
  - Only runs if an active trusted session already exists in Keystore storage (`trustedDevice = true` and not expired).
  - On `1403` / `401`, does not retry; writes a local status flag so the Persian UI prompts the user to log in interactively.

## 3. Refactoring Needed to Share Logic Cleanly

Currently `lib/mobillet.ts` mixes Node-only `node:crypto` calls (`configureMobillet`, `sealPassword`, `encodeSessionCookie`, fallback hashing in `normalizeMobilletTransaction`) with pure schema mapping and Jalali helpers:

1. **Split pure domain logic from Node crypto (`lib/mobillet-normalizer.ts`):**
   - Extract `MobilletDeposit`, `MobilletTransactionElement`, `jalaliMonthToEpochRange()`, `extractMobilletBalance()`, and `normalizeMobilletTransaction()` into a runtime-agnostic module with no `node:crypto` imports (using WebCrypto `crypto.subtle.digest` or deterministic non-crypto/WebCrypto fallback only where `id` is absent).
   - That allows Web/Capacitor UI code, Deno Edge Functions, and Node CLI/MCP tools to share exact types, Jalali date math, `bank_name = "سامان"`, and response normalization without bundling Node built-ins for static Android export.
2. **Reuse `ingest-bank-sync` server-side:**
   - The Android plugin should NOT talk to Supabase tables directly with broad client credentials for bulk bank sync; instead it builds the same <=100-item normalized payload that `tools/mobillet-bridge/cli.mjs` produces and `POST`s it to the existing `ingest-bank-sync` Edge Function with the `bank_sync`-scoped `x-selfmali-token`.
   - All deduplication against SMS rows (`bank_import_links`, `planBankReconciliation`, ambiguous flagging, `ingest_events`, and `record_bank_balance`) stays single-sourced inside `supabase/functions/_shared/reconciliation.ts` + `ingest-bank-sync`.

## 4. Security & Privacy Boundaries

- Zero credentials or PINs stored on disk; only the encrypted Mobillet session and scoped automation tokens live in Keystore-encrypted storage.
- Output of transaction descriptions passes through the same control-character stripping and length bounding before entering `ingest-bank-sync` and stays out of WebView `localStorage`.
- Do not start implementation without explicit approval and verified Android SDK build/test runs against real hardware/emulator.
