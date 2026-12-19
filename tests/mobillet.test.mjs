import assert from "node:assert/strict";
import test from "node:test";
import {
  MobilletError,
  createEmptySession,
  decodeSessionCookie,
  encodeSessionCookie,
  getSessionState,
  mobilletRequest,
  normalizeDigits,
  normalizeMobilletTransaction,
} from "../lib/mobillet.ts";

test("blocks all non-auth POST requests in read-only mode", async () => {
  const session = { ...createEmptySession(), accessToken: "tok" };
  for (const route of ["transfer/deposit", "transfer/card", "transfer/iban", "digital-rial/wallet/charge"]) {
    await assert.rejects(
      () => mobilletRequest(session, route, { method: "POST", body: { amount: 1000 } }),
      (err) => err instanceof MobilletError && err.status === 403 && err.message.includes("read-only"),
    );
  }
});

test("rejects cross-origin upstream routes", async () => {
  const session = { ...createEmptySession(), accessToken: "tok" };
  await assert.rejects(
    () => mobilletRequest(session, "https://evil.example/steal", { baseUrl: "https://mobillet.sb24.com/" }),
    (err) => err instanceof MobilletError && err.status === 400,
  );
});

test("encrypts and decrypts session cookie with AES-256-GCM", () => {
  process.env.MOBILLET_COOKIE_SECRET = "test-secret-for-mobillet-cookie-32b";
  const session = {
    deviceUid: "dev-123",
    accessToken: "abc-token",
    trustedDevice: true,
    cookies: { sid: "1" },
  };
  const encoded = encodeSessionCookie(session);
  assert.ok(encoded.startsWith("gcm."));
  const decoded = decodeSessionCookie(encoded);
  assert.deepEqual(decoded, session);
  assert.equal(getSessionState(decoded).loggedIn, true);
  delete process.env.MOBILLET_COOKIE_SECRET;
});

test("normalizes Mobillet transactions into darayiban IRR import rows", () => {
  const withdrawal = normalizeMobilletTransaction(
    { id: 99123, amount: -250000, type: "WITHDRAW", description: "خرید سوپرمارکت", date: 1700000000 },
    "123-456-789-1",
  );
  assert.equal(withdrawal.type, "withdrawal");
  assert.equal(withdrawal.amount, 250000);
  assert.equal(withdrawal.currency, "IRR");
  assert.equal(withdrawal.source, "import");
  assert.equal(withdrawal.external_ref, "mobillet:99123");
  assert.equal(withdrawal.from_card, "123-456-789-1");

  const deposit = normalizeMobilletTransaction(
    { transactionId: "tx-55", amount: 5000000, type: "DEPOSIT", title: "واریز حقوق" },
    "123-456-789-1",
  );
  assert.equal(deposit.type, "deposit");
  assert.equal(deposit.external_ref, "mobillet:tx-55");
  assert.equal(deposit.to_card, "123-456-789-1");

  assert.equal(normalizeDigits("۱۲۳۴٥٦"), "123456");
});
