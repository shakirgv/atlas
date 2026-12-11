"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { Drawer } from "vaul";
import { toast } from "sonner";
import { Delete, Loader2 } from "lucide-react";
import { createExpense } from "@/actions/expenses";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/types";
import { EXPENSE_CATEGORY_META, formatMoney, rateToBase, round2 } from "@/lib/money";
import { EXPENSE_CATEGORY_ICON } from "@/lib/icons";
import { primaryCurrency } from "@/lib/countries";
import { todayIso } from "@/lib/dates";
import { placeOnDate } from "@/lib/stay";
import { cn } from "@/lib/utils";
import { useRates } from "@/hooks/use-rates";
import { useDefaultTripId, useWorkspace } from "@/components/shell/workspace";
import { CARD_LABEL_KEY } from "./mark-paid-dialog";
import { Checkbox } from "@/components/ui/misc";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"] as const;
const AGAIN_KEY = "atlas:quick-again";
const LAST_CURRENCY_KEY = "atlas:last-currency";

/**
 * The phone's quick add: tap +, type the amount on the keypad, tap a category, and it is saved — spent
 * today, where the trip is today, by card unless cash is picked. "Save & add another" keeps it open.
 */
export function QuickSpend({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const tripId = useDefaultTripId();
  const base = ws.baseCurrency;
  const today = todayIso();
  const { rates } = useRates(base, open);
  const [pending, start] = useTransition();
  const [value, setValue] = useState("");
  const [method, setMethod] = useState<"card" | "cash">("card");
  const [again, setAgain] = useState(() => typeof window !== "undefined" && localStorage.getItem(AGAIN_KEY) === "1");

  const place = useMemo(() => placeOnDate(today, tripId, ws.countries, ws.cities), [today, tripId, ws.countries, ws.cities]);
  const country = ws.countries.find((c) => c.id === place.best?.countryId);
  const city = ws.cities.find((c) => c.id === place.best?.cityId);
  const local = primaryCurrency(country?.country_code) ?? null;
  const choices = useMemo(() => {
    const last = typeof window === "undefined" ? null : localStorage.getItem(LAST_CURRENCY_KEY);
    return [...new Set([local, base, last].filter((c): c is string => Boolean(c)))];
  }, [local, base]);
  const [currency, setCurrency] = useState<string | null>(null);
  const cur = currency ?? choices[0] ?? base;
  const rate = cur === base ? 1 : rateToBase(rates, cur);
  const amount = Number(value) || 0;

  const press = (k: (typeof KEYS)[number]) => {
    if (k === "back") return setValue((v) => v.slice(0, -1));
    setValue((v) => {
      if (k === "." && v.includes(".")) return v;
      if (v.includes(".") && v.split(".")[1]!.length >= 2) return v;
      if (v === "0" && k !== ".") return k;
      return (v || (k === "." ? "0" : "")) + k;
    });
  };

  const save = (category: ExpenseCategory) => {
    if (!amount) return void toast.error(t("budget.quickSpend.typeFirst"));
    if (!tripId) return void toast.error(t("budget.quickSpend.createTrip"));
    if (!rate) return void toast.error(t("budget.quickSpend.noRate", { currency: cur }));
    start(async () => {
      const res = await createExpense({
        trip_id: tripId,
        trip_country_id: place.best?.countryId ?? "",
        city_id: place.best?.cityId ?? "",
        date: today,
        title: "",
        category,
        kind: "actual",
        amount,
        currency: cur,
        fx_rate: rate,
        payment_method: method,
        wallet_id: "",
        card_label: method === "card" ? (localStorage.getItem(CARD_LABEL_KEY) ?? "") : "",
      });
      if (!res.ok) return void toast.error(res.error);
      localStorage.setItem(LAST_CURRENCY_KEY, cur);
      toast.success(`${EXPENSE_CATEGORY_META[category].label} · ${formatMoney(amount, cur)}`, { description: cur === base ? undefined : `≈ ${formatMoney(round2(amount * rate), base)}` });
      setValue("");
      if (!again) onOpenChange(false);
    });
  };

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col rounded-t-[22px] bg-surface pb-[calc(12px+env(safe-area-inset-bottom))] outline-none">
          <Drawer.Title className="sr-only">{t("budget.quickSpend.title")}</Drawer.Title>
          <Drawer.Description className="sr-only">{t("budget.quickSpend.description")}</Drawer.Description>
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-ink/15" />
          <div className="flex flex-col gap-3 px-4 pt-3">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs text-muted">
                  {place.day ? t("budget.quickSpend.day", { day: place.day }) : t("budget.timeline.today")}
                  {city ? ` · ${city.name}` : country ? ` · ${country.flag} ${country.name}` : ""}
                </p>
                <p className={cn("num font-display text-4xl font-semibold", !value && "text-muted")} aria-live="polite">
                  {value || "0"}
                </p>
                {cur !== base && amount > 0 && rate ? <p className="num text-xs text-muted">≈ {formatMoney(round2(amount * rate), base)}</p> : null}
              </div>
              <div className="flex flex-col items-end gap-2">
                <div role="radiogroup" aria-label={t("common.currency")} className="flex gap-1">
                  {choices.map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={cur === c} onClick={() => setCurrency(c)} className={cn("h-8 rounded-full px-3 text-sm font-medium ring-1 ring-border", cur === c ? "bg-ink text-bg ring-ink" : "text-muted")}>
                      {c}
                    </button>
                  ))}
                </div>
                <div role="radiogroup" aria-label={t("budget.markPaid.paidWith")} className="flex gap-1">
                  {(["card", "cash"] as const).map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={cn("h-8 rounded-full px-3 text-sm font-medium capitalize ring-1 ring-border", method === m ? "bg-accent-soft text-ink ring-accent" : "text-muted")}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {KEYS.map((k) => (
                <button key={k} type="button" onClick={() => press(k)} className="num grid h-12 place-items-center rounded-xl bg-surface-2 text-xl font-medium active:bg-ink/10" aria-label={k === "back" ? t("budget.quickSpend.delete") : k}>
                  {k === "back" ? <Delete className="size-5" /> : k}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">{t("budget.quickSpend.tapCategory")}</p>
            <div className="grid grid-cols-5 gap-1.5">
              {EXPENSE_CATEGORIES.map((c) => {
                const Icon = EXPENSE_CATEGORY_ICON[c];
                const meta = EXPENSE_CATEGORY_META[c];
                return (
                  <button key={c} type="button" disabled={pending} onClick={() => save(c)} className="flex flex-col items-center gap-1 rounded-xl p-1.5 text-[11px] font-medium text-ink/80 active:bg-ink/5 disabled:opacity-50">
                    <span className="grid size-10 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${meta.color} 20%, transparent)`, color: meta.color }}>
                      {pending ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-5" />}
                    </span>
                    <span className="w-full truncate text-center">{meta.label}</span>
                  </button>
                );
              })}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={again}
                onCheckedChange={(v) => {
                  setAgain(v === true);
                  localStorage.setItem(AGAIN_KEY, v === true ? "1" : "0");
                }}
              />
              {t("budget.quickSpend.again")}
            </label>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
