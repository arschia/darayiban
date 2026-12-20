import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchAllMarketPrices, MARKET_ICON_MAP } from "../lib/market-prices.ts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("every market symbol maps to a local static SVG icon in public/market-icons", () => {
  for (const [symbol, iconPath] of Object.entries(MARKET_ICON_MAP)) {
    assert.match(iconPath, /^\/market-icons\/[a-z0-9-]+\.svg$/);
    const diskPath = path.join(rootDir, "public", iconPath.slice(1));
    assert.equal(existsSync(diskPath), true, `Missing icon for ${symbol}: ${diskPath}`);
  }
});

test("fetchAllMarketPrices parses MihanArz payloads, scrubs control chars, and ignores unknown symbols", async () => {
  const mockFetch = async (url) => {
    const type = new URL(String(url)).searchParams.get("type");
    if (type === "currency") {
      return new Response(
        JSON.stringify({
          ok: true,
          data: [
            { s: "USD", n: "دلار\nآمریکا", p: 287500, c: 0.35, img: "https://evil.invalid/x.svg" },
            { s: "AED", n: "درهم امارات", p: 78957, c: 0.1 },
            { s: "TRY", n: "لیر ترکیه", p: 5650, c: 0.18 },
            { s: "CNY", n: "یوآن چین", p: 43190, c: 0.16 },
            { s: "CHF", n: "فرانک سوئیس", p: 333370, c: -0.01 },
            { s: "JPY", n: "یکصد ین ژاپن", p: 179106, c: -0.21 },
            { s: "UNKNOWN", n: "Bad", p: 100, c: 0 },
          ],
        }),
        { status: 200 },
      );
    }
    if (type === "gold") {
      return new Response(
        JSON.stringify({
          ok: true,
          data: [
            { s: "IR_GOLD_18K", n: "طلای 18 عیار", p: 25202700, c: 0.25, u: "هر گرم" },
            { s: "IR_COIN_EMAMI", n: "سکه امامی", p: 251660000, c: -0.91, u: "هر عدد" },
            { s: "IR_COIN_HALF", n: "نیم سکه", p: 130610000, c: -1.78, u: "هر عدد" },
          ],
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        ok: true,
        data: [
          { s: "BTC", n: "بیت‌کوین", p: 13564884880, c: -0.98 },
          { s: "ETH", n: "اتریوم", p: 450925964, c: -1.14 },
          { s: "USDT", n: "تتر", p: 291027, c: -0.02 },
        ],
      }),
      { status: 200 },
    );
  };

  const result = await fetchAllMarketPrices(mockFetch);
  assert.equal(result.ok, true);
  assert.equal(result.currency.length, 6);
  assert.equal(result.gold.length, 3);
  assert.equal(result.crypto.length, 3);
  assert.equal(result.currency[0].name, "دلار آمریکا");
  assert.equal(result.currency[0].iconPath, "/market-icons/usd.svg");
  assert.equal(result.gold[0].unit, "هر گرم");
  assert.equal(result.crypto[2].iconPath, "/market-icons/usdt.svg");
});
