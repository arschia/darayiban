import { NextResponse } from "next/server";
import { fetchAllMarketPrices, type MarketPricesPayload } from "../../../lib/market-prices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 25_000;
let cached: { expiresAt: number; payload: MarketPricesPayload } | null = null;

function headers(cache: string) {
  return { "Cache-Control": cache, "Access-Control-Allow-Origin": "https://localhost" };
}

export async function GET() {
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return NextResponse.json(cached.payload, {
      headers: headers("public, max-age=15, s-maxage=25"),
    });
  }

  try {
    const payload = await fetchAllMarketPrices();
    cached = { expiresAt: now + CACHE_TTL_MS, payload };
    return NextResponse.json(payload, {
      headers: headers("public, max-age=15, s-maxage=25"),
    });
  } catch {
    if (cached) {
      return NextResponse.json(cached.payload, {
        headers: headers("public, max-age=5"),
      });
    }
    return NextResponse.json(
      { ok: false, error: "دریافت نرخ لحظه‌ای بازار موقتاً در دسترس نیست." },
      { status: 502, headers: headers("no-store") },
    );
  }
}
