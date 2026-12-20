# Mobillet API Schema Report

> Source note: Baseline schema and sanitized fixtures are derived from the audited `DevURANIUM/saman-api` MIT OpenAPI spec and example responses. Running `node scripts/mobillet-capture.mjs` against a live account updates these files with your own sanitized payloads.

## `GET account/deposits`

| JSON Path | Types | Nullable | Observed Safe Enums |
|---|---|---|---|
| `deposits` | array | no | — |
| `deposits[].balance` | number | no | — |
| `deposits[].card.balance` | number | no | — |
| `deposits[].card.cardStatus` | string | no | OK |
| `deposits[].card.cardType` | string | no | DEBIT |
| `deposits[].card.currency` | string | no | ریال |
| `deposits[].card.pan` | string | no | — |
| `deposits[].card.securePan` | string | no | — |
| `deposits[].createdDate` | number | no | — |
| `deposits[].currency` | string | no | ریال |
| `deposits[].depositStatus` | string | no | OPEN |
| `deposits[].depositType.code` | string | no | — |
| `deposits[].depositType.title` | string | no | — |
| `deposits[].iban` | string | no | — |
| `deposits[].number` | string | no | — |
| `deposits[].title` | string | no | — |
| `status.code` | number | no | — |
| `status.name` | string | no | OK |

## `GET transactions`

Query parameters: `depositNumber` (string), `page` (0-based integer), `size` (integer `1..100`), `fromDate` (Unix seconds), `toDate` (Unix seconds), `isWithdrawal` (boolean, optional).

| JSON Path | Types | Nullable | Observed Safe Enums |
|---|---|---|---|
| `depositNumber` | string | no | — |
| `elements` | array | no | — |
| `elements[].amount` | number | no | — |
| `elements[].branch` | string | yes | — |
| `elements[].currency` | string | no | ریال |
| `elements[].description` | string | no | — |
| `elements[].id` | string | no | — |
| `elements[].isWithdrawal` | boolean | no | false, true |
| `elements[].longDate` | number | no | — |
| `elements[].persianDate` | string | no | — |
| `elements[].title` | string | no | — |
| `hasNext` | boolean | no | false, true |
| `hasPrevious` | boolean | no | false, true |
| `limit` | number | no | — |
| `numberOfElements` | number | no | — |
| `page` | number | no | — |
| `status.code` | number | no | — |

## Derived Contract Notes

- **Pagination fields:** 0-indexed `page`, `size` (`1..100`), `hasNext` boolean, `numberOfElements`.
- **Amount unit:** Rials (`IRR` / `"ریال"`), positive integer on both `deposits[].balance` and `elements[].amount`.
- **Direction encoding:** `elements[].isWithdrawal` boolean (`true` = withdrawal, `false` = deposit). Never infer direction from amount sign!
- **Date format & timezone:** `longDate` is Unix epoch milliseconds; `persianDate` is formatted in `Asia/Tehran` (`YYYY/MM/DD HH:mm:ss`). Query filters `fromDate` and `toDate` take Unix epoch **seconds**.
- **ID stability:** `elements[].id` is an opaque string. If an element lacks `id`, fallback key uses `mobillet:h_<sha256_16>` over `(depositNumber|longDate|amount|isWithdrawal|title|description)`.
- **Card-to-deposit linkage:** `deposits[].card.pan` / `securePan` links the deposit to the card number suffix (`account_hint`) reported by Saman SMS alerts.
