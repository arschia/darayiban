import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMobilletSchemaMarkdown,
  sanitizeMobilletPayload,
  scanSanitizedPayload,
} from "../lib/mobillet-sanitizer.ts";

test("sanitizer scrubs IBANs, 16-digit cards, 10+ digit runs, names, and deny-list terms while preserving structure", () => {
  const fakeIban = "IR" + "0560080180001234567890".padStart(24, "1");
  const fakePan = "621986" + "1099887766";
  const fakeRef = "075982" + "580476";
  const sampleRaw = {
    deposits: [
      {
        id: 881234567890,
        number: "123-456-7890123-4",
        iban: fakeIban,
        title: "سپرده کوتاه مدت علی محمدی",
        balance: 12345678,
        currency: "ریال",
        depositStatus: "OPEN",
        createdDate: 1793500000000,
        card: {
          pan: fakePan,
          securePan: "6219-86**-****-7766",
          fullName: "علی محمدی",
          expireDate: "140801",
        },
      },
    ],
    elements: [
      {
        id: "998877" + "66554433",
        title: "خرید از فروشگاه شهروند",
        amount: 450000,
        currency: "ریال",
        persianDate: "۱۴۰۵/۰۹/۱۵ ۱۴:۲۰:۰۰",
        longDate: 1793500000000,
        isWithdrawal: true,
        description: `پرداخت قبض به ش م ${fakeRef} از ک ${fakePan}`,
        trackerId: fakeRef,
      },
    ],
    hasNext: true,
    hasPrevious: false,
    status: { code: 0, name: "OK" },
  };

  const denyList = ["علی محمدی", "فروشگاه شهروند"];
  const sanitized = sanitizeMobilletPayload(sampleRaw, { denyList });

  // Structure & types preserved
  assert.equal(typeof sanitized.deposits[0].balance, "number");
  assert.notEqual(sanitized.deposits[0].balance, sampleRaw.deposits[0].balance);
  assert.equal(
    String(sanitized.deposits[0].balance).length,
    String(sampleRaw.deposits[0].balance).length,
  );
  assert.equal(typeof sanitized.elements[0].isWithdrawal, "boolean");
  assert.equal(sanitized.elements[0].isWithdrawal, true);
  assert.equal(sanitized.hasNext, true);
  assert.equal(sanitized.deposits[0].currency, "ریال");
  assert.equal(sanitized.deposits[0].depositStatus, "OPEN");

  // Date shifted deterministically preserving time-of-day
  assert.ok(sanitized.elements[0].longDate < sampleRaw.elements[0].longDate);
  assert.match(sanitized.elements[0].persianDate, /۱۴:۲۰:۰۰$/);

  // Leak scanner must report zero findings
  const findings = scanSanitizedPayload(sanitized, denyList);
  assert.deepEqual(findings, []);

  // Raw payload must fail the leak scanner
  const rawFindings = scanSanitizedPayload(sampleRaw, denyList);
  assert.ok(rawFindings.length >= 4);
});

test("schema markdown generator outputs paths and enums without real values", () => {
  const sanitized = sanitizeMobilletPayload({
    deposits: [{ number: "100-200-3000001-1", balance: 2500000, currency: "ریال", depositStatus: "OPEN" }],
    elements: [{ id: "tx-1", amount: 500000, isWithdrawal: true, persianDate: "1404/09/01 10:00:00" }],
    hasNext: false,
  });

  const md = buildMobilletSchemaMarkdown({
    deposits: { deposits: sanitized.deposits },
    transactionsPages: [{ elements: sanitized.elements, hasNext: sanitized.hasNext }],
  });

  assert.match(md, /`deposits\[\]\.number`/);
  assert.match(md, /`elements\[\]\.isWithdrawal`/);
  assert.match(md, /OPEN/);
  assert.doesNotMatch(md, /2500000/);
  assert.doesNotMatch(md, /500000/);
});

test("scanSanitizedPayload flags leftover IBAN, 16-digit PAN, 10+ digit string, or deny-list hit", () => {
  const leaky = {
    iban: "IR" + "1".repeat(24),
    pan: "1".repeat(16),
    note: `secret ref ${"1".repeat(10)} and Ali`,
  };
  const findings = scanSanitizedPayload(leaky, ["Ali"]);
  assert.ok(findings.some((item) => item.includes("IBAN")));
  assert.ok(findings.some((item) => item.includes("16-digit")));
  assert.ok(findings.some((item) => item.includes("10+ digit")));
  assert.ok(findings.some((item) => item.includes("deny-list")));
});
