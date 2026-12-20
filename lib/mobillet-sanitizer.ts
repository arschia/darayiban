import crypto from "node:crypto";

const SENSITIVE_NAME_KEYS = new Set([
  "firstname",
  "lastname",
  "fullname",
  "name",
  "title",
  "label",
  "description",
  "note",
  "branch",
  "value",
  "message",
  "localizeddescription",
]);

const ID_KEYS = new Set([
  "id",
  "transactionid",
  "referencenumber",
  "referralnumber",
  "paymentnumber",
  "trackerid",
  "iban",
  "ibanid",
  "pan",
  "securepan",
  "number",
  "depositnumber",
  "accountnumber",
  "identifier",
]);

const AMOUNT_KEYS = new Set([
  "amount",
  "transactionamount",
  "balance",
  "min",
  "max",
  "dailyremaining",
  "monthlyremaining",
  "minotpticketamount",
  "ownotpticketamount",
  "minimumopeningamount",
  "own",
  "satna",
  "deposit",
  "paya",
  "pol",
]);

const TIMESTAMP_KEYS = new Set([
  "longdate",
  "createddate",
  "issuedate",
  "inaugurationdate",
  "date",
  "transactiondate",
  "createdat",
  "timestamp",
]);

const SAFE_ENUM_KEYS = new Set([
  "currency",
  "depositstatus",
  "cardstatus",
  "cardtype",
  "transactiontype",
  "groupenname",
  "type",
  "loglevel",
  "hasnext",
  "hasprevious",
  "iswithdrawal",
  "withdrawal",
  "isdeposit",
  "balanceavailable",
  "trusteddevice",
  "ebankingconnected",
  "isprivate",
  "private",
  "isfavorite",
  "favorite",
  "paymentable",
  "transferable",
  "topupable",
  "haschequebook",
  "iscommercial",
  "requiredotp",
]);

// Constant 180-day backward shift preserves relative order and exact time-of-day.
export const DATE_SHIFT_MS = -180 * 24 * 60 * 60 * 1000;

export type SanitizerOptions = {
  seed?: string;
  denyList?: string[];
};

function digestBytes(seed: string, value: string): Buffer {
  return crypto.createHash("sha256").update(`${seed}:${value}`).digest();
}

function deterministicDigits(seed: string, value: string, length: number): string {
  let out = "";
  let counter = 0;
  while (out.length < length) {
    const hash = digestBytes(seed, `${value}#${counter++}`);
    for (const byte of hash) {
      out += String(byte % 10);
      if (out.length === length) break;
    }
  }
  return out;
}

function sanitizeCardString(seed: string, raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const fake4 = deterministicDigits(seed, digits || raw, 4);
  if (raw.includes("-")) {
    return `XXXX-XXXX-XXXX-${fake4}`;
  }
  return `${"X".repeat(Math.max(4, raw.length - 4))}${fake4}`;
}

function sanitizeIbanString(seed: string, raw: string): string {
  const fake4 = deterministicDigits(seed, raw, 4);
  return `IR${"X".repeat(20)}${fake4}`;
}

function sanitizeDepositNumber(seed: string, raw: string): string {
  return raw.replace(/\d+/g, (seg) => {
    const replaced = deterministicDigits(seed, `${raw}:${seg}`, seg.length);
    return seg.length > 1 && seg[0] !== "0" && replaced[0] === "0"
      ? `1${replaced.slice(1)}`
      : replaced;
  });
}

function sanitizeAmountNumber(seed: string, raw: number, keyHint: string): number {
  if (!Number.isFinite(raw) || raw === 0) return raw;
  const sign = raw < 0 ? -1 : 1;
  const absInt = Math.abs(Math.trunc(raw));
  const len = String(absInt).length;
  const digits = deterministicDigits(seed, `${keyHint}:${absInt}`, len);
  const first = digits[0] === "0" ? "1" : digits[0];
  let next = Number(`${first}${digits.slice(1)}`);
  if (next === absInt) {
    next = absInt > 1 ? absInt - 1 : absInt + 1;
  }
  return sign * next;
}

function shiftEpoch(raw: number): number {
  if (!Number.isFinite(raw)) return raw;
  const isSeconds = raw > 1e9 && raw < 1e12;
  const ms = isSeconds ? raw * 1000 : raw;
  const shifted = ms + DATE_SHIFT_MS;
  return isSeconds ? Math.trunc(shifted / 1000) : shifted;
}

function shiftDateString(raw: string): string {
  const trimmed = raw.trim();
  const jalali = trimmed.match(/^([0-9\u06f0-\u06f9]{4})\/([0-9\u06f0-\u06f9]{2})\/([0-9\u06f0-\u06f9]{2})(.*)$/);
  if (jalali) {
    // Shift year by -1 to mask real year while keeping month/day and time-of-day format intact.
    const toLatin = (s: string) =>
      s.replace(/[\u06f0-\u06f9]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
    const usesPersian = /[\u06f0-\u06f9]/.test(jalali[1]);
    const year = Math.max(1390, Number(toLatin(jalali[1])) - 1);
    const yearStr = usesPersian
      ? String(year).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])
      : String(year);
    return `${yearStr}/${jalali[2]}/${jalali[3]}${jalali[4]}`;
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed + DATE_SHIFT_MS).toISOString();
  }
  return raw;
}

function scrubFreeText(seed: string, raw: string, denyList: string[]): string {
  let out = raw;
  for (const term of denyList) {
    const clean = term.trim();
    if (clean.length >= 2) {
      out = out.split(clean).join("نمونه");
    }
  }
  // Scrub any embedded IBANs, 16-digit cards, masked PANs with BINs, or 10+ digit runs inside free text.
  out = out
    .replace(/\bIR\d{24}\b/gi, (m) => sanitizeIbanString(seed, m))
    .replace(/(?<!\d)\d{16}(?!\d)/g, (m) => sanitizeCardString(seed, m))
    .replace(/\b\d{6}[*Xx-]{2,8}\d{4}\b/g, (m) => sanitizeCardString(seed, m))
    .replace(/\d{10,}/g, (m) => `r_${digestBytes(seed, m).toString("hex").slice(0, 8)}`);

  if (/[\u0600-\u06FF]/.test(out)) {
    return out.length > 24 ? "متن نمونه تراکنش بانکی" : "نمونه";
  }
  return out.length > 24 ? "sample transaction text" : "sample";
}

function sanitizeValue(
  value: unknown,
  key: string,
  seed: string,
  denyList: string[],
): unknown {
  if (value === null || value === undefined || typeof value === "boolean") {
    return value;
  }

  const lowerKey = key.toLowerCase();

  if (typeof value === "number") {
    if (TIMESTAMP_KEYS.has(lowerKey) || (value > 1e12 && value < 3e12)) {
      return shiftEpoch(value);
    }
    if (AMOUNT_KEYS.has(lowerKey)) {
      return sanitizeAmountNumber(seed, value, lowerKey);
    }
    if (ID_KEYS.has(lowerKey) || Math.abs(value) >= 1_000_000_000) {
      const len = Math.min(8, Math.max(4, String(Math.abs(Math.trunc(value))).length));
      return Number(deterministicDigits(seed, `${lowerKey}:${value}`, len).replace(/^0/, "1"));
    }
    return value;
  }

  if (typeof value === "string") {
    if (value === "") return "";
    if (/^https?:\/\//i.test(value)) {
      return "https://example.invalid/asset";
    }
    if (lowerKey === "persiandate" || lowerKey.includes("date")) {
      return shiftDateString(value);
    }
    if (/^IR\d{24}$/i.test(value) || lowerKey.includes("iban")) {
      return sanitizeIbanString(seed, value);
    }
    if (lowerKey === "pan" || lowerKey === "securepan" || /^\d{16}$/.test(value)) {
      return sanitizeCardString(seed, value);
    }
    if (lowerKey === "depositnumber" || (lowerKey === "number" && /^\d[\d-]{5,}\d$/.test(value))) {
      return sanitizeDepositNumber(seed, value);
    }
    if (lowerKey === "expiredate" && /^\d{6}$/.test(value)) {
      return "140801";
    }
    if (ID_KEYS.has(lowerKey) || /\d{10,}/.test(value)) {
      if (lowerKey === "id" || lowerKey.includes("tracker") || lowerKey.includes("ref") || lowerKey.includes("payment")) {
        return `id_${digestBytes(seed, value).toString("hex").slice(0, 12)}`;
      }
    }
    if (SAFE_ENUM_KEYS.has(lowerKey) && value.length <= 32 && !/\d{6,}/.test(value)) {
      // Ensure deny-list still wins even on enum-like fields.
      const lower = value.toLowerCase();
      if (!denyList.some((d) => d.trim().length >= 2 && lower.includes(d.trim().toLowerCase()))) {
        return value;
      }
    }
    if (SENSITIVE_NAME_KEYS.has(lowerKey) || lowerKey.includes("name") || lowerKey.includes("title") || lowerKey.includes("desc")) {
      return scrubFreeText(seed, value, denyList);
    }
    return scrubFreeText(seed, value, denyList);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, key, seed, denyList));
  }

  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeValue(v, k, seed, denyList);
    }
    return out;
  }

  return value;
}

export function sanitizeMobilletPayload<T>(payload: T, options: SanitizerOptions = {}): T {
  const seed = options.seed ?? "darayiban-fixture-v1";
  const denyList = (options.denyList ?? []).map((item) => item.trim()).filter(Boolean);
  return sanitizeValue(payload, "", seed, denyList) as T;
}

export function scanSanitizedPayload(
  payload: unknown,
  denyList: string[] = [],
): string[] {
  const findings: string[] = [];
  const rawJson = JSON.stringify(payload);

  if (/IR\d{24}/i.test(rawJson)) {
    findings.push("Contains unmasked IR+24 IBAN");
  }
  if (/(?<!\d)\d{16}(?!\d)/.test(rawJson)) {
    findings.push("Contains unmasked 16-digit number");
  }

  function walkStrings(node: unknown, path: string) {
    if (typeof node === "string") {
      if (/\d{10,}/.test(node)) {
        findings.push(`String contains 10+ digit run at ${path}`);
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, idx) => walkStrings(item, `${path}[${idx}]`));
      return;
    }
    if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        walkStrings(v, path ? `${path}.${k}` : k);
      }
    }
  }
  walkStrings(payload, "");

  const lowerJson = rawJson.toLowerCase();
  for (const term of denyList) {
    const clean = term.trim();
    if (clean.length >= 2 && lowerJson.includes(clean.toLowerCase())) {
      findings.push(`Contains deny-list term (${clean.length} chars)`);
    }
  }

  return findings;
}

type FieldStats = {
  types: Set<string>;
  nullable: boolean;
  enums: Set<string>;
};

function collectSchema(node: unknown, path: string, map: Map<string, FieldStats>, currentKey = "") {
  if (!map.has(path)) {
    map.set(path, { types: new Set(), nullable: false, enums: new Set() });
  }
  const entry = map.get(path)!;

  if (node === null) {
    entry.nullable = true;
    entry.types.add("null");
    return;
  }
  if (Array.isArray(node)) {
    entry.types.add("array");
    for (const item of node) {
      collectSchema(item, `${path}[]`, map, currentKey);
    }
    return;
  }
  const t = typeof node;
  entry.types.add(t);
  if (t === "boolean") {
    entry.enums.add(String(node));
    return;
  }
  if (t === "string" && SAFE_ENUM_KEYS.has(currentKey.toLowerCase()) && (node as string).length <= 32) {
    entry.enums.add(node as string);
    return;
  }
  if (t === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const nextPath = path ? `${path}.${k}` : k;
      collectSchema(v, nextPath, map, k);
    }
  }
}

export function buildMobilletSchemaMarkdown(fixtures: {
  deposits?: Record<string, unknown>;
  transactionsPages?: Array<Record<string, unknown>>;
}): string {
  const lines: string[] = [
    "# Mobillet API Schema Report",
    "",
    "Generated strictly from sanitized local capture fixtures. No personal data or real values are included.",
    "",
  ];

  const sections: Array<[string, unknown]> = [];
  if (fixtures.deposits) sections.push(["GET account/deposits", fixtures.deposits]);
  if (fixtures.transactionsPages?.length) {
    sections.push(["GET transactions", fixtures.transactionsPages]);
  }

  for (const [title, data] of sections) {
    const map = new Map<string, FieldStats>();
    if (Array.isArray(data)) {
      for (const page of data) collectSchema(page, "", map);
    } else {
      collectSchema(data, "", map);
    }

    lines.push(`## ${title}`, "");
    lines.push("| JSON Path | Types | Nullable | Observed Safe Enums |");
    lines.push("|---|---|---|---|");
    for (const [p, stats] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (!p) continue;
      const types = [...stats.types].filter((t) => t !== "null").join(" \\| ") || "null";
      const enums = stats.enums.size ? [...stats.enums].sort().join(", ") : "—";
      lines.push(`| \`${p}\` | ${types} | ${stats.nullable ? "yes" : "no"} | ${enums} |`);
    }
    lines.push("");
  }

  lines.push("## Derived Contract Notes", "");
  lines.push("- **Pagination fields:** inspect `hasNext`, `hasPrevious`, `numberOfElements`, `page`, `limit` under `GET transactions`.");
  lines.push("- **Amount unit:** verify `currency` field (`ریال` = IRR).");
  lines.push("- **Direction encoding:** inspect boolean/type fields on `elements[]` (e.g. `isWithdrawal`, `transactionType`).");
  lines.push("- **Date format & timezone:** inspect `longDate` (Unix ms) and `persianDate` (Asia/Tehran Jalali string).");
  lines.push("- **ID stability:** verify `elements[].id` presence across consecutive pages.");
  lines.push("");

  return lines.join("\n");
}
