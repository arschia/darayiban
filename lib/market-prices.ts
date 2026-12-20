export type MarketSectionKey = "currency" | "gold" | "crypto";

export type MarketPriceItem = {
  symbol: string;
  name: string;
  priceToman: number;
  changePercent: number;
  unit?: string;
  iconPath: string;
};

export type MarketPricesPayload = {
  ok: boolean;
  updatedAt: string;
  currency: MarketPriceItem[];
  gold: MarketPriceItem[];
  crypto: MarketPriceItem[];
};

export const MARKET_SECTION_SYMBOLS: Record<MarketSectionKey, readonly string[]> = {
  currency: ["USD", "AED", "TRY", "CNY", "CHF", "JPY"],
  gold: ["IR_GOLD_18K", "IR_COIN_EMAMI", "IR_COIN_HALF"],
  crypto: ["BTC", "ETH", "USDT"],
};

export const MARKET_ICON_MAP: Record<string, string> = {
  USD: "/market-icons/usd.svg",
  AED: "/market-icons/aed.svg",
  TRY: "/market-icons/try.svg",
  CNY: "/market-icons/cny.svg",
  CHF: "/market-icons/chf.svg",
  JPY: "/market-icons/jpy.svg",
  IR_GOLD_18K: "/market-icons/gold-18k.svg",
  IR_COIN_EMAMI: "/market-icons/coin-emami.svg",
  IR_COIN_HALF: "/market-icons/coin-half.svg",
  BTC: "/market-icons/btc.svg",
  ETH: "/market-icons/eth.svg",
  USDT: "/market-icons/usdt.svg",
};

const FALLBACK_LABELS: Record<string, { name: string; unit?: string }> = {
  USD: { name: "دلار آمریکا" },
  AED: { name: "درهم امارات" },
  TRY: { name: "لیر ترکیه" },
  CNY: { name: "یوآن چین" },
  CHF: { name: "فرانک سوئیس" },
  JPY: { name: "یکصد ین ژاپن" },
  IR_GOLD_18K: { name: "طلای ۱۸ عیار", unit: "هر گرم" },
  IR_COIN_EMAMI: { name: "سکه امامی", unit: "هر عدد" },
  IR_COIN_HALF: { name: "نیم سکه", unit: "هر عدد" },
  BTC: { name: "بیت‌کوین" },
  ETH: { name: "اتریوم" },
  USDT: { name: "تتر" },
};

const MIHANARZ_ENDPOINT = "https://mihanarz.com/widget-data.php";

function cleanLabel(value: unknown, fallback: string, maxLen = 48): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
  return cleaned || fallback;
}

type UpstreamItem = {
  s?: unknown;
  n?: unknown;
  p?: unknown;
  c?: unknown;
  u?: unknown;
};

async function fetchSection(
  section: MarketSectionKey,
  fetchImpl: typeof fetch,
): Promise<MarketPriceItem[]> {
  const syms = MARKET_SECTION_SYMBOLS[section];
  const url = `${MIHANARZ_ENDPOINT}?type=${section}&syms=${syms.join(",")}`;
  const res = await fetchImpl(url, {
    headers: { Accept: "application/json" },
    signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(8000) : undefined,
  });
  if (!res.ok) throw new Error(`market_upstream_${res.status}`);
  const payload = (await res.json()) as { ok?: unknown; data?: unknown };
  if (!payload?.ok || !Array.isArray(payload.data)) {
    throw new Error("market_invalid_payload");
  }

  const bySymbol = new Map<string, MarketPriceItem>();
  for (const raw of payload.data as UpstreamItem[]) {
    const symbol = typeof raw?.s === "string" ? raw.s.trim().toUpperCase() : "";
    const iconPath = MARKET_ICON_MAP[symbol];
    if (!iconPath) continue;
    const priceToman = Number(raw?.p);
    if (!Number.isFinite(priceToman) || priceToman <= 0) continue;
    const changeRaw = Number(raw?.c);
    const changePercent = Number.isFinite(changeRaw) ? Math.round(changeRaw * 100) / 100 : 0;
    const fallback = FALLBACK_LABELS[symbol] ?? { name: symbol };
    const unit = typeof raw?.u === "string"
      ? cleanLabel(raw.u, fallback.unit ?? "", 24) || undefined
      : fallback.unit;

    bySymbol.set(symbol, {
      symbol,
      name: cleanLabel(raw?.n, fallback.name),
      priceToman: Math.round(priceToman),
      changePercent,
      ...(unit ? { unit } : {}),
      iconPath,
    });
  }

  return syms
    .map((sym) => bySymbol.get(sym))
    .filter((item): item is MarketPriceItem => Boolean(item));
}

export async function fetchAllMarketPrices(
  fetchImpl: typeof fetch = fetch,
): Promise<MarketPricesPayload> {
  const [currency, gold, crypto] = await Promise.all([
    fetchSection("currency", fetchImpl),
    fetchSection("gold", fetchImpl),
    fetchSection("crypto", fetchImpl),
  ]);

  return {
    ok: true,
    updatedAt: new Date().toISOString(),
    currency,
    gold,
    crypto,
  };
}
