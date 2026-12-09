"use client";
import { useCallback } from "react";
import { costParts, type CostParts } from "@/lib/place-money";
import { useRates } from "@/hooks/use-rates";
import { useWorkspace } from "@/components/shell/workspace";

type Costed = { cost_estimate: number | string | null; cost_currency: string | null; country_code?: string | null };

/**
 * A place's cost with its base-currency equivalent, from the rates the page already fetched once (cached per session).
 * While the rates load, or when there is none for a currency, only the original amount comes back.
 */
export function usePlaceMoney() {
  const ws = useWorkspace();
  const { rates } = useRates(ws.baseCurrency);
  const parts = useCallback((p: Costed): CostParts | null => costParts(p, ws.baseCurrency, rates), [ws.baseCurrency, rates]);
  return { parts, baseCurrency: ws.baseCurrency, rates };
}
