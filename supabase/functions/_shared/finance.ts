export const columns = {
  transactions:
    "id,type,amount,currency,description,category,tags,bank_name,source,transaction_time,updated_at",
  assets: "id,asset_type,quantity,purchase_price,purchase_date,notes",
  budgets:
    "id,name,amount,currency,period_start,period_end,tag,notes,updated_at",
  obligations:
    "id,kind,title,counterparty,original_amount,remaining_amount,currency,due_date,status,notes,updated_at",
  bank_balances: "id,bank_name,balance,currency,reported_at,updated_at",
  budget_targets: "id,asset_type,target_percentage",
  accounts: "id,name,bank_name,account_type,currency,current_balance,is_active",
  categories: "id,name,kind",
  notification_preferences:
    "daily_limit,daily_limit_enabled,daily_summary_enabled,daily_summary_time,timezone",
  assistant_spending_rules:
    "id,title,threshold,tag,category,starts_on,ends_on,timezone,enabled",
};
export function safeData(value: unknown): unknown {
  if (typeof value === "string") {
    return value.slice(0, 800).replace(
      /(?:\d[ -]?){12,}/g,
      "[شماره حساب پوشانده شد]",
    );
  }
  if (Array.isArray(value)) return value.map(safeData);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        key === "id" && typeof item === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
            .test(item)
          ? item
          : safeData(item),
      ]),
    );
  }
  return value;
}
export const converted = (raw: Record<string, unknown>) => {
  const result = { ...raw };
  const currency = String(raw.currency ?? "IRR");
  for (
    const key of [
      "amount",
      "purchase_price",
      "balance",
      "current_balance",
      "original_amount",
      "remaining_amount",
      "threshold",
      "daily_limit",
    ]
  ) {
    if (key in result) {
      result[key + "_toman"] = raw[key] == null
        ? null
        : currency === "IRR"
        ? Number(raw[key]) / 10
        : currency === "IRT"
        ? Number(raw[key])
        : null;
      delete result[key];
    }
  }
  return safeData(result);
};
