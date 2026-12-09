/** A place's cost beside its base-currency equivalent: "₹600 · ≈ AZN 12". Pure, so the rounding and the fallbacks are tested. */
import { formatMoney, rateToBase, type FxRates } from "@/lib/money";
import { primaryCurrency } from "@/lib/countries";

type Costed = { cost_estimate: number | string | null; cost_currency: string | null; country_code?: string | null };

/** The currency a cost is in: the one saved with it, else the country's own, else the base currency. */
export function costCurrency(p: Pick<Costed, "cost_currency" | "country_code">, baseCurrency: string): string {
  return p.cost_currency || primaryCurrency(p.country_code) || baseCurrency;
}

/** The amount in the base currency, or null when there is no rate for the currency. */
export function toBase(amount: number, currency: string, baseCurrency: string, rates: FxRates | null): number | null {
  if (currency === baseCurrency) return amount;
  if (!rates || rates.base !== baseCurrency) return null;
  const r = rateToBase(rates, currency);
  return r === null ? null : amount * r;
}

/** "AZN 12" for ten and over, with cents below that. */
export function formatBase(value: number, baseCurrency: string) {
  return formatMoney(value, baseCurrency, { decimals: Math.abs(value) >= 10 ? 0 : 2 }).replace(/\s/g, " ");
}

export type CostParts = { original: string; base: string | null; baseValue: number | null; currency: string };

/** Null when the place has no cost. Without a rate only the original comes back, never an error. */
export function costParts(p: Costed, baseCurrency: string, rates: FxRates | null): CostParts | null {
  if (p.cost_estimate === null || p.cost_estimate === undefined || p.cost_estimate === "") return null;
  const amount = Number(p.cost_estimate);
  if (!Number.isFinite(amount)) return null;
  const currency = costCurrency(p, baseCurrency);
  const baseValue = toBase(amount, currency, baseCurrency, rates);
  const original = formatMoney(amount, currency);
  return { original, currency, baseValue, base: baseValue === null || currency === baseCurrency ? null : `≈ ${formatBase(baseValue, baseCurrency)}` };
}

/** "₹600 · ≈ AZN 12", or just "₹600". */
export function costLine(parts: CostParts | null): string {
  return parts ? [parts.original, parts.base].filter(Boolean).join(" · ") : "";
}
