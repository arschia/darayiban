import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  ALLOWED_UPSTREAM_GETS,
  ALLOWED_UPSTREAM_POSTS,
  MobilletError,
  createEmptySession,
  decodeSessionCookie,
  encodeSessionCookie,
  extractMobilletBalance,
  fetchMobilletTransactionsRange,
  getSessionState,
  isMobilletWebEnabled,
  jalaliMonthToEpochRange,
  mobilletRequest,
  normalizeDigits,
  normalizeMobilletTransaction,
  redactSecrets,
} from "../lib/mobillet.ts";
import {
  MAX_FAILED_LOGINS_PER_HOUR,
  MAX_REQUESTS_PER_WINDOW,
  checkRateLimit,
  clearLoginFailures,
  createRateLimitStore,
  isLoginLockedOut,
  recordLoginFailure,
} from "../lib/mobillet-rate-limit.ts";

test("POST allow-list blocks all non-auth write routes", async () => {
  const session = { ...createEmptySession(), accessToken: "tok" };
  assert.deepEqual([...ALLOWED_UPSTREAM_POSTS].sort(), [
    "user/login",
    "user/verify-mobile",
    "verification/generate-code",
  ]);
  for (const route of [
    "transfer/deposit",
    "transfer/card",
    "transfer/iban",
    "cards/owner",
    "digital-rial/wallet",
    "digital-rial/wallet/charge",
    "user/change-password",
  ]) {
    await assert.rejects(
      () => mobilletRequest(session, route, { method: "POST", body: { amount: 1000 } }),
      (err) => err instanceof MobilletError && err.status === 403 && err.message.includes("read-only"),
    );
  }
});

test("GET allow-list permits only safe read routes and blocks unverified routes or traversal", async () => {
  const session = { ...createEmptySession(), accessToken: "tok" };
  assert.deepEqual([...ALLOWED_UPSTREAM_GETS].sort(), [
    "account/deposits",
    "config",
    "transactions",
  ]);
  for (const badRoute of [
    "account/cards",
    "clubs",
    "user/",
    "transactions/../clubs",
    "transfer/recent/card",
  ]) {
    await assert.rejects(
      () => mobilletRequest(session, badRoute, { method: "GET" }),
      (err) => err instanceof MobilletError && (err.status === 400 || err.status === 403),
    );
  }
});

test("rejects cross-origin upstream routes and never echoes upstream error text", async () => {
  const session = { ...createEmptySession(), accessToken: "tok" };
  await assert.rejects(
    () => mobilletRequest(session, "https://evil.example/steal", { baseUrl: "https://mobillet.sb24.com/" }),
    (err) => err instanceof MobilletError && err.status === 400,
  );

  await assert.rejects(
    () =>
      mobilletRequest(session, "account/deposits", {
        method: "GET",
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ status: { code: -999, message: "SECRET_INTERNAL_UPSTREAM_TRACE" } }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      }),
    (err) =>
      err instanceof MobilletError &&
      err.status === 422 &&
      !err.message.includes("SECRET_INTERNAL_UPSTREAM_TRACE"),
  );
});

test("requires 32+ char MOBILLET_COOKIE_SECRET and rejects plain cookies", () => {
  const prev = process.env.MOBILLET_COOKIE_SECRET;
  try {
    delete process.env.MOBILLET_COOKIE_SECRET;
    assert.throws(
      () => encodeSessionCookie(createEmptySession()),
      (err) => err instanceof MobilletError && err.status === 503,
    );
    assert.throws(
      () => decodeSessionCookie("plain.eyJkZXZpY2VVaWQiOiJ4In0"),
      (err) => err instanceof MobilletError && err.status === 503,
    );

    process.env.MOBILLET_COOKIE_SECRET = "short";
    assert.throws(
      () => encodeSessionCookie(createEmptySession()),
      (err) => err instanceof MobilletError && err.status === 503,
    );

    process.env.MOBILLET_COOKIE_SECRET = "a-very-secure-cookie-secret-with-32-plus-bytes";
    const session = {
      deviceUid: "dev-123",
      accessToken: "abc-token",
      trustedDevice: true,
      cookies: { sid: "1" },
    };
    const encoded = encodeSessionCookie(session);
    assert.ok(encoded.startsWith("gcm."));
    assert.deepEqual(decodeSessionCookie(encoded), session);
    assert.equal(decodeSessionCookie("plain.eyJkZXZpY2VVaWQiOiJ4In0"), null);
    assert.equal(getSessionState(session).loggedIn, true);
  } finally {
    if (prev === undefined) delete process.env.MOBILLET_COOKIE_SECRET;
    else process.env.MOBILLET_COOKIE_SECRET = prev;
  }
});

test("MOBILLET_WEB_ENABLED defaults off in production and on in development", () => {
  const prevFlag = process.env.MOBILLET_WEB_ENABLED;
  const prevEnv = process.env.NODE_ENV;
  try {
    delete process.env.MOBILLET_WEB_ENABLED;
    process.env.NODE_ENV = "production";
    assert.equal(isMobilletWebEnabled(), false);
    process.env.NODE_ENV = "development";
    assert.equal(isMobilletWebEnabled(), true);

    process.env.NODE_ENV = "production";
    process.env.MOBILLET_WEB_ENABLED = "1";
    assert.equal(isMobilletWebEnabled(), true);

    process.env.NODE_ENV = "development";
    process.env.MOBILLET_WEB_ENABLED = "0";
    assert.equal(isMobilletWebEnabled(), false);
  } finally {
    if (prevFlag === undefined) delete process.env.MOBILLET_WEB_ENABLED;
    else process.env.MOBILLET_WEB_ENABLED = prevFlag;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});

test("enforces rate limit and 3-failed-login lockout per hour", () => {
  const store = createRateLimitStore();
  const keys = ["user:u1", "ip:1.2.3.4"];
  const t0 = 1_700_000_000_000;

  for (let i = 0; i < MAX_REQUESTS_PER_WINDOW; i++) {
    assert.equal(checkRateLimit(store, keys, t0 + i), true);
  }
  assert.equal(checkRateLimit(store, keys, t0 + 100), false);
  assert.equal(checkRateLimit(store, keys, t0 + 61_000), true);

  for (let i = 0; i < MAX_FAILED_LOGINS_PER_HOUR; i++) {
    assert.equal(isLoginLockedOut(store, keys, t0 + i), false);
    recordLoginFailure(store, keys, t0 + i);
  }
  assert.equal(isLoginLockedOut(store, keys, t0 + 1000), true);
  assert.equal(isLoginLockedOut(store, keys, t0 + 61 * 60 * 1000), false);

  clearLoginFailures(store, keys);
  assert.equal(isLoginLockedOut(store, keys, t0 + 1000), false);
});

test("redacts sensitive values and normalizes Saman bank_name", () => {
  const sampleIban = "IR" + "0".repeat(24);
  const redacted = redactSecrets(
    `Bearer eyJhbGciOiJIUzI1NiJ9 {"password":"p@ss","pin2":"1234"} card 1111222233334444 ${sampleIban}\r\nnext`,
  );
  assert.doesNotMatch(redacted, /eyJhbGciOiJIUzI1NiJ9/);
  assert.doesNotMatch(redacted, /p@ss/);
  assert.doesNotMatch(redacted, /1111222233334444/);
  assert.doesNotMatch(redacted, /IR\d{24}/);
  assert.doesNotMatch(redacted, /[\r\n]/);
});

test("normalizes Mobillet fixtures strictly using isWithdrawal, longDate, and extracts live balances", async () => {
  const depositsFixture = JSON.parse(
    await readFile(new URL("./fixtures/mobillet/deposits.json", import.meta.url), "utf8"),
  );
  const page0Fixture = JSON.parse(
    await readFile(new URL("./fixtures/mobillet/transactions-page-0.json", import.meta.url), "utf8"),
  );
  const page1Fixture = JSON.parse(
    await readFile(new URL("./fixtures/mobillet/transactions-page-1.json", import.meta.url), "utf8"),
  );

  const balance = extractMobilletBalance(depositsFixture.deposits[0], "2026-12-20T00:00:00.000Z");
  assert.equal(balance.bank_name, "سامان");
  assert.equal(balance.account_hint, "4444");
  assert.equal(balance.balance_irr, 12500000);
  assert.equal(balance.currency, "IRR");

  // Multi-page pagination fetches page 0 and page 1 and respects isWithdrawal
  const session = { ...createEmptySession(), accessToken: "tok" };
  const result = await fetchMobilletTransactionsRange(session, {
    depositNumber: depositsFixture.deposits[0].number,
    accountHint: balance.account_hint,
    delayMs: 0,
    fetchImpl: async (url) => {
      const page = new URL(String(url)).searchParams.get("page");
      const body = page === "1" ? page1Fixture : page0Fixture;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  assert.equal(result.pagesFetched, 2);
  assert.equal(result.truncated, false);
  assert.equal(result.transactions.length, 4);
  assert.equal(result.transactions[0].type, "withdrawal");
  assert.equal(result.transactions[0].amount, 806740);
  assert.equal(result.transactions[0].from_card, "4444");
  assert.equal(result.transactions[2].type, "deposit");
  assert.equal(result.transactions[2].to_card, "4444");
  assert.equal(result.transactions[3].external_ref, "mobillet:id_tx_withdrawal_fee");

  // Missing isWithdrawal must return null (never guess positive amount as deposit)
  assert.equal(
    normalizeMobilletTransaction({ id: "x", amount: 50000, longDate: 1764925200000 }),
    null,
  );

  // Jalali Azar 1405 range in Tehran (+03:30)
  const azar = jalaliMonthToEpochRange(1405, 9);
  assert.equal(new Date(azar.fromDate * 1000).toISOString(), "2026-11-21T20:30:00.000Z");
  assert.equal(new Date((azar.toDate + 1) * 1000).toISOString(), "2026-12-21T20:30:00.000Z");

  // Category inference and clean human-readable descriptions (no noisy branch/tracking clutter)
  assert.equal(result.transactions[0].category, "قبوض");
  assert.equal(result.transactions[1].category, "خوراک");
  assert.equal(result.transactions[2].category, "انتقال وجه");
  assert.equal(result.transactions[0].description.includes("شعبه مرکزی"), false);

  assert.equal(normalizeDigits("۱۲۳۴٥٦"), "123456");
});

test("beautifies messy Saman Bank descriptions and learns merchants by terminal ID and counterparty card", async () => {
  const {
    applyLearnedMerchants,
    buildLearnedMerchantMap,
    formatMobilletTransactionDetails,
    needsMobilletCleanup,
    visibleTransactionTags,
  } = await import("../lib/mobillet-format.ts");
  const ownCard = ["6219", "0000", "0000", "4444"].join("");
  const otherCard = ["6063", "0000", "0000", "7712"].join("");

  const telecomRaw =
    `خرید کالا و خدمات از اینترنت 98496154 تجارت الکترونیک پارسیان از ک ${ownCard} ش م 752402545379 ش پ 640380 — خدمات و ابزار مخابراتی — شعبه مرکزي *باجه فروش غير حضوري*-2137`;
  assert.equal(needsMobilletCleanup(telecomRaw), true);
  const telecom = formatMobilletTransactionDetails({
    description: telecomRaw,
    type: "withdrawal",
    existingFromCard: "4444",
  });
  assert.equal(telecom.description, "خدمات و ابزار مخابراتی (خرید اینترنتی)");
  assert.equal(telecom.category, "قبوض");
  assert.equal(telecom.merchantKey, "m:term:98496154");
  assert.deepEqual(visibleTransactionTags(telecom.tags), ["موبایلت", "آنلاین"]);
  assert.ok(telecom.tags.includes("m:term:98496154"));
  assert.equal(needsMobilletCleanup(telecom.description), false);

  const billRaw =
    `پرداخت قبوض از اینترنت 06187538 آسان پرداخت پرشین از ک ${ownCard} ح ش م 000000000476 ش پ 580476 — پرداخت قبض — شعبه مرکزي *باجه فروش غير حضوري*-2137`;
  const bill = formatMobilletTransactionDetails({ description: billRaw, type: "withdrawal", existingFromCard: "4444" });
  assert.equal(bill.description, "پرداخت قبض (آسان پرداخت)");
  assert.equal(bill.category, "قبوض");
  assert.equal(bill.merchantKey, "m:term:06187538");
  assert.deepEqual(visibleTransactionTags(bill.tags), ["موبایلت", "قبض"]);

  const posSupermarketRaw =
    `خرید کالا و خدمات از پایانه فروش 12981606 پرداخت الکترونیک سامان1 از ک ${ownCard} ش م 867789639457 ش پ 652913 — سوپر مارکت — شعبه مرکزي *باجه فروش غير حضوري*-2137`;
  const posSuper = formatMobilletTransactionDetails({ description: posSupermarketRaw, type: "withdrawal", existingFromCard: "4444" });
  assert.equal(posSuper.description, "سوپر مارکت (کارت‌خوان)");
  assert.equal(posSuper.category, "خوراک");
  assert.equal(posSuper.merchantKey, "m:term:12981606");
  assert.deepEqual(visibleTransactionTags(posSuper.tags), ["موبایلت", "کارت‌خوان"]);

  const posGenericRaw =
    `خرید کالا و خدمات از پایانه فروش 09073398 به پرداخت ملت از ک ${ownCard} ش م 369068973512 ش پ 973512 — سایر برداشت — شعبه مرکزي *باجه فروش غير حضوري*-2137`;
  const posGeneric = formatMobilletTransactionDetails({ description: posGenericRaw, type: "withdrawal", existingFromCard: "4444" });
  assert.equal(posGeneric.description, "خرید با کارت‌خوان (به‌پرداخت ملت)");
  assert.equal(posGeneric.category, "خرید");
  assert.equal(posGeneric.merchantKey, "m:term:09073398");

  const transferRaw =
    `انتقال از اینترنت 00019001 قرض الحسنه مهر از ک ${otherCard} ش م 635315803031 ش پ 803031 — دریافت از کارت — شعبه مرکزي *باجه فروش غير حضوري*-2137`;
  const transfer = formatMobilletTransactionDetails({
    description: transferRaw,
    type: "deposit",
    existingToCard: "4444",
  });
  assert.equal(transfer.description, "واریز کارت‌به‌کارت از قرض‌الحسنه مهر (کارت 7712)");
  assert.equal(transfer.category, "انتقال وجه");
  assert.equal(transfer.merchantKey, "m:card:7712");
  assert.equal(transfer.fromCard, "7712");
  assert.equal(transfer.toCard, "4444");
  assert.deepEqual(visibleTransactionTags(transfer.tags), ["موبایلت", "کارت‌به‌کارت"]);

  // Auto-learning ignores generic auto descriptions and learns user-named terminals & counterparty cards
  const learnedMap = buildLearnedMerchantMap([
    {
      type: "withdrawal",
      description: "خرید با کارت‌خوان (به‌پرداخت ملت)",
      category: "خرید",
      tags: ["موبایلت", "کارت‌خوان", "m:term:09073398"],
    },
    {
      type: "withdrawal",
      description: "کافه سر کوچه",
      category: "خوراک",
      tags: ["موبایلت", "کارت‌خوان", "قهوه", "m:term:09073398"],
      updated_at: "2026-12-20T05:00:00.000Z",
    },
    {
      type: "withdrawal",
      description: "کافه سر کوچه",
      category: "خوراک",
      tags: ["موبایلت", "کارت‌خوان", "قهوه", "m:term:09073398"],
      updated_at: "2026-12-20T05:05:00.000Z",
    },
    {
      type: "deposit",
      description: "واریز از علی",
      category: "انتقال وجه",
      from_card: "7712",
      to_card: "4444",
      tags: ["موبایلت", "m:card:7712"],
      updated_at: "2026-12-20T05:10:00.000Z",
    },
  ]);

  assert.equal(learnedMap.get("m:term:09073398")?.description, "کافه سر کوچه");
  assert.equal(learnedMap.get("m:term:09073398")?.count, 2);
  assert.equal(learnedMap.get("m:card:7712")?.description, "واریز از علی");

  const { rows: applied, matchedCount } = applyLearnedMerchants(
    [
      {
        type: "withdrawal",
        description: posGeneric.description,
        category: posGeneric.category,
        tags: posGeneric.tags,
        from_card: posGeneric.fromCard,
        to_card: posGeneric.toCard,
      },
      {
        type: "deposit",
        description: transfer.description,
        category: transfer.category,
        tags: transfer.tags,
        from_card: transfer.fromCard,
        to_card: transfer.toCard,
      },
    ],
    learnedMap,
  );
  assert.equal(matchedCount, 2);
  assert.equal(applied[0].description, "کافه سر کوچه");
  assert.equal(applied[0].category, "خوراک");
  assert.ok(applied[0].tags.includes("قهوه"));
  assert.ok(applied[0].tags.includes("m:term:09073398"));
  assert.equal(applied[1].description, "واریز از علی");
});

test("sends x-bridge-key only to HTTPS custom gateways, blocks plaintext remote gateways, and redacts header", async () => {
  const prevSecret = process.env.MOBILLET_BRIDGE_SECRET;
  process.env.MOBILLET_BRIDGE_SECRET = "super-secret-bridge-key-32-chars-min";
  try {
    const session = { ...createEmptySession(), accessToken: "tok" };

    // Plaintext remote HTTP gateway must be rejected
    await assert.rejects(
      () =>
        mobilletRequest(session, "account/deposits", {
          baseUrl: "http://203.0.113.10/",
          fetchImpl: async () => new Response("{}"),
        }),
      (err) => err?.code === "INSECURE_GATEWAY" && err?.status === 503,
    );

    // Custom HTTPS gateway receives x-bridge-key
    let customHeaders = null;
    await mobilletRequest(session, "account/deposits", {
      baseUrl: "https://gateway.example.invalid/",
      fetchImpl: async (_url, init) => {
        customHeaders = init?.headers;
        return new Response(JSON.stringify({ status: { code: 0 }, deposits: [] }), { status: 200 });
      },
    });
    assert.equal(customHeaders["x-bridge-key"], "super-secret-bridge-key-32-chars-min");

    // Default bank host must NEVER receive x-bridge-key
    let bankHeaders = null;
    await mobilletRequest(session, "account/deposits", {
      baseUrl: "https://mobillet.sb24.com/",
      fetchImpl: async (_url, init) => {
        bankHeaders = init?.headers;
        return new Response(JSON.stringify({ status: { code: 0 }, deposits: [] }), { status: 200 });
      },
    });
    assert.equal(bankHeaders["x-bridge-key"], undefined);

    assert.doesNotMatch(
      redactSecrets("x-bridge-key: super-secret-bridge-key-32-chars-min"),
      /super-secret-bridge-key/,
    );
  } finally {
    if (prevSecret === undefined) delete process.env.MOBILLET_BRIDGE_SECRET;
    else process.env.MOBILLET_BRIDGE_SECRET = prevSecret;
  }
});

test("fetchMobilletSyncViaGateway syncs balances and transactions in one HTTPS request and refuses direct bank host", async () => {
  const { fetchMobilletSyncViaGateway } = await import("../lib/mobillet.ts");
  const prevSecret = process.env.MOBILLET_BRIDGE_SECRET;
  process.env.MOBILLET_BRIDGE_SECRET = "gateway-sync-secret-32-chars-long";
  try {
    const session = { ...createEmptySession(), accessToken: "tok" };

    await assert.rejects(() =>
      fetchMobilletSyncViaGateway(session, {
        baseUrl: "https://mobillet.sb24.com/",
        fetchImpl: async () => new Response("{}"),
      }),
    );

    let calledUrl = "";
    let calledHeaders = null;
    const synced = await fetchMobilletSyncViaGateway(session, {
      baseUrl: "https://gateway.example.invalid/",
      fetchImpl: async (url, init) => {
        calledUrl = String(url);
        calledHeaders = init?.headers;
        return new Response(
          JSON.stringify({
            status: { code: 0 },
            deposits: [
              { number: "100-200-1000001-1", title: "سپرده نمونه", balance: 9394810, card: { pan: "XXXXXXXXXXXX4444" } },
            ],
            byDeposit: [
              {
                depositNumber: "100-200-1000001-1",
                elements: [
                  {
                    id: "gw_tx_1",
                    title: "پرداخت قبض",
                    amount: 500000,
                    longDate: 1764925200000,
                    isWithdrawal: true,
                    description: "پرداخت قبض نمونه",
                  },
                ],
              },
            ],
            pagesFetched: 1,
            truncated: false,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    assert.equal(calledUrl, "https://gateway.example.invalid/sync-range");
    assert.equal(calledHeaders["x-bridge-key"], "gateway-sync-secret-32-chars-long");
    assert.equal(calledHeaders.connection, "close");
    assert.equal(synced.balances.length, 1);
    assert.equal(synced.balances[0].balance_irr, 9394810);
    assert.equal(synced.transactions.length, 1);
    assert.equal(synced.transactions[0].external_ref, "mobillet:gw_tx_1");
    assert.equal(synced.transactions[0].category, "قبوض");
  } finally {
    if (prevSecret === undefined) delete process.env.MOBILLET_BRIDGE_SECRET;
    else process.env.MOBILLET_BRIDGE_SECRET = prevSecret;
  }
});
