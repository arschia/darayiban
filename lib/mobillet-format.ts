export const MERCHANT_TAG_PREFIX = "m:";

export type FormattedMobilletDetails = {
  description: string;
  category: string;
  tags: string[];
  fromCard: string | null;
  toCard: string | null;
  merchantKey: string | null;
};

export type MerchantLearningCandidate = {
  id?: string;
  type: "deposit" | "withdrawal";
  description?: string | null;
  category?: string | null;
  tags?: string[] | null;
  from_card?: string | null;
  to_card?: string | null;
  updated_at?: string | null;
  transaction_time?: string | null;
};

export type LearnedMerchantRule = {
  key: string;
  description: string;
  category: string;
  tags: string[];
  count: number;
};

const GENERIC_BANK_TITLES = new Set([
  "سایر برداشت",
  "سایر واریز",
  "سایر",
  "برداشت",
  "واریز",
  "خرید",
  "پرداخت قبض",
  "پرداخت قبوض",
  "دریافت از کارت",
  "انتقال وجه",
  "انتقال",
  "برداشت بانکی",
  "واریز بانکی",
]);

const PSP_AND_BANK_LABELS: Array<[RegExp, string]> = [
  [/آسان\s*پرداخت\s*پرشین|آسان\s*پرداخت/, "آسان پرداخت"],
  [/تجارت\s*الکترونیک\s*پارسیان/, "درگاه پارسیان"],
  [/(?:شرکت\s+)?به\s*پرداخت\s*ملت/, "به‌پرداخت ملت"],
  [/پرداخت\s*الکترونیک\s*سامان\d*/, "سامان‌کیش"],
  [/ایران\s*کیش/, "ایران‌کیش"],
  [/پرداخت\s*الکترونیک\s*سداد|سداد/, "سداد"],
  [/فن\s*آوا/, "فن‌آوا"],
  [/پرداخت\s*الکترونیک\s*پاسارگاد/, "درگاه پاسارگاد"],
  [/سپهر\s*صادرات/, "سپهر صادرات"],
  [/قرض\s*الحسنه\s*مهر(?:\s*ایران)?/, "قرض‌الحسنه مهر"],
  [/قرض\s*الحسنه\s*رسالت/, "بانک رسالت"],
  [/\bبلو\b|بلوبانک/, "بلوبانک"],
  [/پاسارگاد/, "بانک پاسارگاد"],
  [/پارسیان/, "بانک پارسیان"],
  [/سامان/, "بانک سامان"],
  [/اقتصاد\s*نوین/, "بانک اقتصاد نوین"],
  [/کشاورزی/, "بانک کشاورزی"],
  [/صادرات/, "بانک صادرات"],
  [/تجارت/, "بانک تجارت"],
  [/آینده/, "بانک آینده"],
  [/رفاه/, "بانک رفاه"],
  [/سپه/, "بانک سپه"],
  [/شهر/, "بانک شهر"],
  [/دی/, "بانک دی"],
  [/سینا/, "بانک سینا"],
  [/مسکن/, "بانک مسکن"],
  [/ملت/, "بانک ملت"],
  [/ملی/, "بانک ملی"],
];

function normalizePersianText(input: string): string {
  return input
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\u06f0-\u06f9]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[\u0660-\u0669]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, " ")
    .trim();
}

export function isMerchantKeyTag(tag: string): boolean {
  return tag.startsWith(MERCHANT_TAG_PREFIX);
}

export function visibleTransactionTags(tags?: string[] | null): string[] {
  return (tags ?? []).filter((tag) => Boolean(tag) && !isMerchantKeyTag(tag));
}

export function extractMerchantKey(tx: {
  tags?: string[] | null;
  description?: string | null;
  type?: "deposit" | "withdrawal";
  category?: string | null;
  from_card?: string | null;
  to_card?: string | null;
}): string | null {
  const existingTag = (tx.tags ?? []).find((tag) => isMerchantKeyTag(tag));
  if (existingTag) return existingTag;

  const text = normalizePersianText(tx.description ?? "");
  const terminalMatch = text.match(
    /^(?:خرید\s+کالا\s+و\s+خدمات\s+از\s+(?:اینترنت|پایانه\s+فروش)|پرداخت\s+قبوض?\s+از\s+اینترنت)\s+(\d{5,12})\b/,
  );
  if (terminalMatch) {
    return `${MERCHANT_TAG_PREFIX}term:${terminalMatch[1]}`;
  }

  const isTransfer =
    tx.category === "انتقال وجه" ||
    /انتقال|کارت‌به‌کارت|کارت به کارت|دریافت از کارت/.test(text);
  if (isTransfer) {
    const cardFromDesc = text.match(/(?:از|به)\s+ک\s*(\d{12,19})/)?.[1]?.slice(-4)
      ?? text.match(/\(کارت\s+(\d{4})\)/)?.[1];
    const counterparty =
      tx.type === "deposit"
        ? (tx.from_card && tx.from_card !== tx.to_card ? tx.from_card : cardFromDesc)
        : (tx.to_card && tx.to_card !== tx.from_card ? tx.to_card : cardFromDesc);
    const digits = (counterparty ?? "").replace(/\D/g, "");
    if (digits.length >= 4) {
      return `${MERCHANT_TAG_PREFIX}card:${digits.slice(-4)}`;
    }
  }

  return null;
}

export function inferMobilletCategory(text: string): string {
  const value = normalizePersianText(text);
  if (/حقوق|دستمزد/.test(value)) return "حقوق";
  if (/قبض|قبوض|صورتحساب|مخابرات|مخابراتی|شارژ|همراه اول|ایرانسل|رایتل|برق|گاز|آب/.test(value)) return "قبوض";
  if (/سوپر\s*مارکت|رستوران|کافه|فست\s*فود|غذا|نانوایی|شیرینی|پروتئین|خواربار|میوه|اسنپ\s*فود/.test(value)) return "خوراک";
  if (/اسنپ|تپسی|تاکسی|بنزین|سوخت|پمپ|مترو|اتوبوس|هواپیما|قطار|بلیط|پارکینگ|عوارض/.test(value)) return "رفت‌وآمد";
  if (/انتقال|کارت به کارت|کارت‌به‌کارت|دریافت از کارت|پایا|ساتنا|شبا/.test(value)) return "انتقال وجه";
  if (/سینما|تئاتر|کنسرت|باشگاه|ورزش|تفریح|هتل|سفر/.test(value)) return "تفریح";
  if (/خرید|فروشگاه|پایانه فروش|کارت‌خوان|دیجی|داروخانه|پوشاک|پزشک|درمان/.test(value)) return "خرید";
  return "سایر";
}

function cleanMerchantOrBank(rawSegment: string): string | null {
  const cleaned = normalizePersianText(rawSegment)
    .replace(/\b\d{4,}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  for (const [pattern, label] of PSP_AND_BANK_LABELS) {
    if (pattern.test(cleaned)) return label;
  }
  return cleaned.length <= 36 ? cleaned : cleaned.slice(0, 36).trim();
}

function stripNoisyBankBoilerplate(raw: string): string {
  return normalizePersianText(raw)
    .replace(/\s*—\s*شعبه\s+.*$/g, "")
    .replace(/\s*شعبه\s+مرکزی.*$/g, "")
    .replace(/\s*\*?باجه\s+فروش\s+غیر\s*حضوری\*?[-0-9\s]*/g, "")
    .replace(/\s*(?:ح\s+)?ش\s*م\s*\d+/g, "")
    .replace(/\s*ش\s*پ\s*\d+/g, "")
    .replace(/\s*(?:از|به)\s+ک\s*\d{12,19}/g, "")
    .replace(/\b\d{16}\b/g, "")
    .replace(/\b\d{8,}\b/g, "")
    .replace(/\s*—\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function needsMobilletCleanup(description: string | null | undefined): boolean {
  if (!description) return false;
  const text = normalizePersianText(description);
  return (
    /(?:^|\s)ش\s*م\s*\d+/.test(text) ||
    /(?:^|\s)ش\s*پ\s*\d+/.test(text) ||
    /باجه\s+فروش/.test(text) ||
    /(?:از|به)\s+ک\s*\d{12,19}/.test(text) ||
    /^خرید\s+کالا\s+و\s+خدمات\s+از\s+/.test(text) ||
    /^پرداخت\s+قبوض\s+از\s+اینترنت\s+\d+/.test(text) ||
    /^انتقال\s+از\s+اینترنت\s+\d+/.test(text) ||
    /\b\d{16}\b/.test(text)
  );
}

export function isAutoGeneratedBankDescription(description: string | null | undefined): boolean {
  const text = normalizePersianText(description ?? "");
  if (!text) return true;
  if (needsMobilletCleanup(text)) return true;
  if (GENERIC_BANK_TITLES.has(text)) return true;
  return (
    /^خرید اینترنتی(?:\s*\(|$)/.test(text) ||
    /^خرید با کارت‌خوان(?:\s*\(|$)/.test(text) ||
    /^پرداخت قبض(?:\s*\(|$)/.test(text) ||
    /^(?:واریز|انتقال)\s+کارت‌به‌کارت(?:\s|$)/.test(text) ||
    /^برداشت نقدی از خودپرداز$/.test(text) ||
    /^کارمزد بانکی$/.test(text) ||
    /\((?:خرید اینترنتی|کارت‌خوان|خودپرداز)\)$/.test(text)
  );
}

export function formatMobilletTransactionDetails(input: {
  description?: string | null;
  title?: string | null;
  type: "deposit" | "withdrawal";
  existingFromCard?: string | null;
  existingToCard?: string | null;
  existingTags?: string[] | null;
}): FormattedMobilletDetails {
  const rawDesc = normalizePersianText(input.description ?? "");
  const rawTitleProp = normalizePersianText(input.title ?? "");

  const segments = rawDesc
    .split(/\s*—\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^شعبه\s/.test(part) && !/^پیگیری\s/.test(part) && !/^شماره پرداخت\s/.test(part));

  const primary = segments[0] ?? "";
  const embeddedTitle = segments.length > 1 ? segments[1] : "";
  const rawTitle = rawTitleProp || embeddedTitle;
  const specificTitle = rawTitle && !GENERIC_BANK_TITLES.has(rawTitle) ? rawTitle : "";

  const cardInDescMatch = primary.match(/(?:از|به)\s+ک\s*(\d{12,19})/);
  const descCardLast4 = cardInDescMatch ? cardInDescMatch[1].slice(-4) : null;

  let fromCard = input.existingFromCard ?? null;
  const toCard = input.existingToCard ?? null;
  if (descCardLast4) {
    if (input.type === "deposit" && descCardLast4 !== toCard) {
      fromCard = descCardLast4;
    } else if (input.type === "withdrawal" && !fromCard) {
      fromCard = descCardLast4;
    }
  }

  const prefixMatch = primary.match(
    /^(پرداخت\s+قبوض?\s+از\s+اینترنت|خرید\s+کالا\s+و\s+خدمات\s+از\s+اینترنت|خرید\s+کالا\s+و\s+خدمات\s+از\s+پایانه\s+فروش|انتقال\s+از\s+اینترنت|برداشت\s+وجه\s+از\s+خودپرداز)\s+(\d+)?\s*(.+?)(?:\s+(?:از|به)\s+ک\s*\d|\s+(?:ح\s+)?ش\s*م\s*\d|\s+ش\s*پ\s*\d|$)/,
  );
  const actionKind = prefixMatch?.[1] ?? "";
  const terminalDigits = prefixMatch?.[2] ?? "";
  const provider = prefixMatch?.[3] ? cleanMerchantOrBank(prefixMatch[3]) : null;

  const extraTags = new Set<string>(
    (input.existingTags ?? ["موبایلت"]).filter((tag) => Boolean(tag && tag.trim())),
  );
  if (extraTags.size === 0) extraTags.add("موبایلت");

  let merchantKey: string | null =
    (input.existingTags ?? []).find((tag) => isMerchantKeyTag(tag)) ?? null;
  let cleanDescription = "";

  if (/پرداخت\s+قبوض?/.test(actionKind) || /پرداخت\s+قبض/.test(rawTitle)) {
    cleanDescription = provider ? `پرداخت قبض (${provider})` : "پرداخت قبض";
    extraTags.add("قبض");
    if (!merchantKey && terminalDigits.length >= 5) {
      merchantKey = `${MERCHANT_TAG_PREFIX}term:${terminalDigits}`;
    }
  } else if (/خرید\s+کالا\s+و\s+خدمات\s+از\s+اینترنت/.test(actionKind)) {
    extraTags.add("آنلاین");
    if (!merchantKey && terminalDigits.length >= 5) {
      merchantKey = `${MERCHANT_TAG_PREFIX}term:${terminalDigits}`;
    }
    if (specificTitle) {
      cleanDescription = `${specificTitle} (خرید اینترنتی)`;
    } else {
      cleanDescription = provider ? `خرید اینترنتی (${provider})` : "خرید اینترنتی";
    }
  } else if (/خرید\s+کالا\s+و\s+خدمات\s+از\s+پایانه\s+فروش/.test(actionKind)) {
    extraTags.add("کارت‌خوان");
    if (!merchantKey && terminalDigits.length >= 5) {
      merchantKey = `${MERCHANT_TAG_PREFIX}term:${terminalDigits}`;
    }
    if (specificTitle) {
      cleanDescription = `${specificTitle} (کارت‌خوان)`;
    } else {
      cleanDescription = provider ? `خرید با کارت‌خوان (${provider})` : "خرید با کارت‌خوان";
    }
  } else if (/انتقال\s+از\s+اینترنت/.test(actionKind) || /دریافت\s+از\s+کارت/.test(rawTitle)) {
    extraTags.add("کارت‌به‌کارت");
    const isDeposit = input.type === "deposit";
    const ownCard = isDeposit ? toCard : fromCard;
    const counterpartyLast4 = descCardLast4 && descCardLast4 !== ownCard ? descCardLast4 : null;
    if (!merchantKey && counterpartyLast4) {
      merchantKey = `${MERCHANT_TAG_PREFIX}card:${counterpartyLast4}`;
    }
    const cardSuffix = counterpartyLast4 ? ` (کارت ${counterpartyLast4})` : "";
    if (isDeposit) {
      cleanDescription = `واریز کارت‌به‌کارت${provider ? ` از ${provider}` : ""}${cardSuffix}`;
    } else {
      cleanDescription = `انتقال کارت‌به‌کارت${provider ? ` به ${provider}` : ""}${cardSuffix}`;
    }
  } else if (/خودپرداز/.test(primary) || /خودپرداز/.test(rawTitle)) {
    extraTags.add("خودپرداز");
    cleanDescription = "برداشت نقدی از خودپرداز";
  } else if (/پایا|ساتنا|پل/.test(`${primary} ${rawTitle}`)) {
    const railMatch = `${primary} ${rawTitle}`.match(/(پایا|ساتنا|پل)/);
    const rail = railMatch?.[1] ?? "بانکی";
    extraTags.add(rail);
    const stripped = stripNoisyBankBoilerplate(specificTitle || primary);
    cleanDescription = stripped && stripped.length <= 70 ? stripped : `انتقال ${rail}`;
  } else if (/کارمزد/.test(`${primary} ${rawTitle}`)) {
    extraTags.add("کارمزد");
    cleanDescription = specificTitle || "کارمزد بانکی";
  } else if (/سود/.test(`${primary} ${rawTitle}`) && input.type === "deposit") {
    extraTags.add("سود");
    cleanDescription = "واریز سود سپرده";
  } else if (specificTitle) {
    cleanDescription = specificTitle;
  } else {
    const stripped = stripNoisyBankBoilerplate(primary || rawTitle);
    cleanDescription = stripped || (input.type === "deposit" ? "واریز بانکی" : "برداشت بانکی");
  }

  if (merchantKey) extraTags.add(merchantKey);
  const category = inferMobilletCategory(`${specificTitle} ${cleanDescription} ${rawTitle}`);

  return {
    description: cleanDescription.slice(0, 140),
    category,
    tags: Array.from(extraTags).slice(0, 8),
    fromCard,
    toCard,
    merchantKey,
  };
}

/**
 * Learn merchant names/categories from user-edited transactions sharing a
 * terminal ID (`m:term:<id>`) or counterparty card (`m:card:<last4>`).
 */
export function buildLearnedMerchantMap(
  transactions: MerchantLearningCandidate[],
  minExamples = 1,
): Map<string, LearnedMerchantRule> {
  type Bucket = {
    description: string;
    category: string;
    tags: string[];
    count: number;
    latestTs: number;
  };
  const byKey = new Map<string, Map<string, Bucket>>();

  for (const tx of transactions) {
    const key = extractMerchantKey(tx);
    if (!key) continue;
    const desc = normalizePersianText(tx.description ?? "");
    if (!desc || isAutoGeneratedBankDescription(desc)) continue;

    const ts = Date.parse(tx.updated_at || tx.transaction_time || "") || 0;
    const descMap = byKey.get(key) ?? new Map<string, Bucket>();
    const existing = descMap.get(desc);
    const cleanTags = visibleTransactionTags(tx.tags);
    if (existing) {
      existing.count += 1;
      if (ts >= existing.latestTs) {
        existing.latestTs = ts;
        existing.category = tx.category || existing.category;
        if (cleanTags.length) existing.tags = cleanTags;
      }
    } else {
      descMap.set(desc, {
        description: desc,
        category: tx.category || inferMobilletCategory(desc),
        tags: cleanTags,
        count: 1,
        latestTs: ts,
      });
    }
    byKey.set(key, descMap);
  }

  const learned = new Map<string, LearnedMerchantRule>();
  for (const [key, descMap] of byKey.entries()) {
    const best = Array.from(descMap.values())
      .filter((bucket) => bucket.count >= minExamples)
      .sort((a, b) => (b.count !== a.count ? b.count - a.count : b.latestTs - a.latestTs))[0];
    if (best) {
      learned.set(key, {
        key,
        description: best.description,
        category: best.category,
        tags: best.tags,
        count: best.count,
      });
    }
  }
  return learned;
}

export function applyLearnedMerchants<
  T extends {
    type: "deposit" | "withdrawal";
    description: string | null;
    category: string;
    tags: string[];
    from_card: string | null;
    to_card: string | null;
  },
>(rows: T[], learnedMap: Map<string, LearnedMerchantRule>): { rows: T[]; matchedCount: number } {
  if (!learnedMap.size) return { rows, matchedCount: 0 };
  let matchedCount = 0;
  const updated = rows.map((row) => {
    const key = extractMerchantKey(row);
    if (!key) return row;
    const rule = learnedMap.get(key);
    if (!rule) return row;
    matchedCount += 1;
    const mergedTags = Array.from(new Set([...rule.tags, ...visibleTransactionTags(row.tags), key])).slice(0, 8);
    return {
      ...row,
      description: rule.description,
      category: rule.category || row.category,
      tags: mergedTags,
    };
  });
  return { rows: updated, matchedCount };
}
